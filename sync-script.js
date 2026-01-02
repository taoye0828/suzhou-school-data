#!/usr/bin/env node

/**
 * GitHub到Firestore同步脚本
 * 当schools.json文件更新时，自动同步数据到Firebase Firestore
 * 优化免费层使用，支持增量更新和错误处理
 */

const admin = require('firebase-admin');
const fs = require('fs').promises;
const path = require('path');

// 配置常量
const CONFIG = {
    SCHOOLS_FILE: 'schools.json',
    FIRESTORE_COLLECTION: 'school_cache',
    FIRESTORE_DOCUMENT: 'main_cache',
    MAX_RETRIES: 3,
    RETRY_DELAY: 2000, // 2秒
    BATCH_SIZE: 10, // 批量处理大小
    FREE_TIER_LIMITS: {
        MAX_DAILY_WRITES: 20000,
        MAX_DAILY_READS: 50000,
        SAFETY_MARGIN: 0.8 // 使用80%的限额作为安全边界
    }
};

// 全局变量
let db = null;
let syncStats = {
    startTime: new Date(),
    totalSchools: 0,
    processedSchools: 0,
    errors: [],
    operations: {
        reads: 0,
        writes: 0,
        deletes: 0
    }
};

/**
 * 初始化Firebase Admin SDK
 */
async function initializeFirebase() {
    try {
        console.log('🔧 初始化Firebase连接...');
        
        // 从环境变量获取服务账户密钥
        const serviceAccount = process.env.FIREBASE_SERVICE_ACCOUNT;
        const projectId = process.env.FIREBASE_PROJECT_ID;
        
        if (!serviceAccount) {
            throw new Error('FIREBASE_SERVICE_ACCOUNT环境变量未设置');
        }
        
        if (!projectId) {
            throw new Error('FIREBASE_PROJECT_ID环境变量未设置');
        }
        
        // 解析服务账户JSON
        const serviceAccountKey = JSON.parse(serviceAccount);
        
        // 初始化Firebase Admin
        admin.initializeApp({
            credential: admin.credential.cert(serviceAccountKey),
            projectId: projectId
        });
        
        db = admin.firestore();
        
        // 测试连接
        await db.collection('test').limit(1).get();
        syncStats.operations.reads += 1;
        
        console.log('✅ Firebase连接成功');
        return true;
        
    } catch (error) {
        console.error('❌ Firebase初始化失败:', error.message);
        syncStats.errors.push(`Firebase初始化失败: ${error.message}`);
        return false;
    }
}

/**
 * 读取并解析schools.json文件
 */
async function loadSchoolsData() {
    try {
        console.log('📖 读取学校数据文件...');
        
        const filePath = path.join(__dirname, CONFIG.SCHOOLS_FILE);
        const fileContent = await fs.readFile(filePath, 'utf8');
        const schoolsData = JSON.parse(fileContent);
        
        // 验证数据结构
        if (!schoolsData.schools || !Array.isArray(schoolsData.schools)) {
            throw new Error('无效的数据格式: 缺少schools数组');
        }
        
        syncStats.totalSchools = schoolsData.schools.length;
        
        console.log(`✅ 成功读取 ${syncStats.totalSchools} 所学校数据`);
        console.log(`📅 数据版本: ${schoolsData.version}`);
        console.log(`🕒 最后更新: ${schoolsData.lastUpdated}`);
        
        return schoolsData;
        
    } catch (error) {
        console.error('❌ 读取学校数据失败:', error.message);
        syncStats.errors.push(`读取数据失败: ${error.message}`);
        throw error;
    }
}

/**
 * 检查当前Firestore中的数据
 */
async function getCurrentFirestoreData() {
    try {
        console.log('🔍 检查Firestore中的现有数据...');
        
        const docRef = db.collection(CONFIG.FIRESTORE_COLLECTION).doc(CONFIG.FIRESTORE_DOCUMENT);
        const doc = await docRef.get();
        syncStats.operations.reads += 1;
        
        if (doc.exists) {
            const data = doc.data();
            console.log(`📊 现有数据: ${data.schools?.length || 0} 所学校`);
            console.log(`📅 现有版本: ${data.version || 'unknown'}`);
            return data;
        } else {
            console.log('📊 Firestore中暂无数据');
            return null;
        }
        
    } catch (error) {
        console.error('❌ 检查Firestore数据失败:', error.message);
        syncStats.errors.push(`检查现有数据失败: ${error.message}`);
        return null;
    }
}

/**
 * 检测数据变更
 */
function detectChanges(currentData, newData) {
    console.log('🔄 检测数据变更...');
    
    if (!currentData) {
        console.log('✨ 首次同步，所有数据都是新的');
        return {
            hasChanges: true,
            changeType: 'initial',
            summary: `首次同步 ${newData.schools.length} 所学校`
        };
    }
    
    // 比较版本号
    if (currentData.version === newData.version) {
        console.log('⏭️  版本号相同，跳过同步');
        return {
            hasChanges: false,
            changeType: 'none',
            summary: '数据无变更'
        };
    }
    
    // 比较最后更新时间
    const currentTime = new Date(currentData.lastUpdated || 0);
    const newTime = new Date(newData.lastUpdated);
    
    if (newTime <= currentTime) {
        console.log('⏭️  数据未更新，跳过同步');
        return {
            hasChanges: false,
            changeType: 'none',
            summary: '数据未更新'
        };
    }
    
    // 比较学校数量
    const currentCount = currentData.schools?.length || 0;
    const newCount = newData.schools.length;
    
    console.log(`📈 数据变更检测: ${currentCount} → ${newCount} 所学校`);
    
    return {
        hasChanges: true,
        changeType: 'update',
        summary: `更新数据: ${currentCount} → ${newCount} 所学校`,
        details: {
            previousCount: currentCount,
            newCount: newCount,
            difference: newCount - currentCount
        }
    };
}

/**
 * 验证学校数据
 */
function validateSchoolData(school, index) {
    const errors = [];
    
    // 必填字段验证
    if (!school.id) errors.push('缺少ID');
    if (!school.name) errors.push('缺少名称');
    if (!school.chineseName) errors.push('缺少中文名称');
    if (!school.address) errors.push('缺少地址');
    
    // 坐标验证
    if (!school.location) {
        errors.push('缺少位置信息');
    } else {
        if (typeof school.location.latitude !== 'number' || 
            school.location.latitude < -90 || 
            school.location.latitude > 90) {
            errors.push('纬度无效');
        }
        if (typeof school.location.longitude !== 'number' || 
            school.location.longitude < -180 || 
            school.location.longitude > 180) {
            errors.push('经度无效');
        }
    }
    
    // 录取率验证
    if (school.undergraduateAdmissionRate !== null && 
        school.undergraduateAdmissionRate !== undefined) {
        if (typeof school.undergraduateAdmissionRate !== 'number' ||
            school.undergraduateAdmissionRate < 0 ||
            school.undergraduateAdmissionRate > 1) {
            errors.push('录取率无效');
        }
    }
    
    if (errors.length > 0) {
        const errorMsg = `学校 ${index + 1} (${school.name || 'unknown'}): ${errors.join(', ')}`;
        syncStats.errors.push(errorMsg);
        return false;
    }
    
    return true;
}

/**
 * 同步数据到Firestore
 */
async function syncToFirestore(schoolsData, changeInfo) {
    try {
        console.log('🚀 开始同步数据到Firestore...');
        
        // 验证所有学校数据
        console.log('✅ 验证学校数据...');
        let validSchools = [];
        
        for (let i = 0; i < schoolsData.schools.length; i++) {
            const school = schoolsData.schools[i];
            if (validateSchoolData(school, i)) {
                validSchools.push(school);
            }
        }
        
        if (validSchools.length === 0) {
            throw new Error('没有有效的学校数据');
        }
        
        if (validSchools.length < schoolsData.schools.length) {
            console.log(`⚠️  ${schoolsData.schools.length - validSchools.length} 所学校数据无效，已跳过`);
        }
        
        // 检查免费层限额
        const estimatedWrites = 1; // 单文档写入
        if (syncStats.operations.writes + estimatedWrites > 
            CONFIG.FREE_TIER_LIMITS.MAX_DAILY_WRITES * CONFIG.FREE_TIER_LIMITS.SAFETY_MARGIN) {
            throw new Error('接近免费层写入限额，停止同步');
        }
        
        // 准备Firestore文档数据
        const firestoreData = {
            version: schoolsData.version,
            lastUpdated: admin.firestore.Timestamp.fromDate(new Date(schoolsData.lastUpdated)),
            githubLastModified: admin.firestore.Timestamp.now(),
            schools: validSchools.map(school => ({
                id: school.id,
                name: school.name,
                chineseName: school.chineseName,
                address: school.address,
                phone: school.phone,
                website: school.website,
                description: school.description,
                features: school.features || [],
                admissionInfo: school.admissionInfo,
                imageURL: school.imageURL || null,
                lastYearScoreLine: school.lastYearScoreLine || null,
                undergraduateAdmissionRate: school.undergraduateAdmissionRate || null,
                selfEnrollmentPolicy: school.selfEnrollmentPolicy || null,
                latitude: school.location.latitude,
                longitude: school.location.longitude
            })),
            metadata: {
                totalSchools: validSchools.length,
                syncTime: admin.firestore.Timestamp.now(),
                syncSource: 'github-actions',
                changeType: changeInfo.changeType,
                changeSummary: changeInfo.summary
            }
        };
        
        // 执行写入操作（使用事务确保原子性）
        await db.runTransaction(async (transaction) => {
            const docRef = db.collection(CONFIG.FIRESTORE_COLLECTION).doc(CONFIG.FIRESTORE_DOCUMENT);
            transaction.set(docRef, firestoreData);
        });
        
        syncStats.operations.writes += 1;
        syncStats.processedSchools = validSchools.length;
        
        console.log(`✅ 成功同步 ${validSchools.length} 所学校到Firestore`);
        
        return {
            success: true,
            syncedCount: validSchools.length,
            skippedCount: schoolsData.schools.length - validSchools.length
        };
        
    } catch (error) {
        console.error('❌ 同步到Firestore失败:', error.message);
        syncStats.errors.push(`Firestore同步失败: ${error.message}`);
        throw error;
    }
}
/**
 * 验证同步结果
 */
async function validateSyncResult(expectedCount) {
    try {
        console.log('🔍 验证同步结果...');
        
        const docRef = db.collection(CONFIG.FIRESTORE_COLLECTION).doc(CONFIG.FIRESTORE_DOCUMENT);
        const doc = await docRef.get();
        syncStats.operations.reads += 1;
        
        if (!doc.exists) {
            throw new Error('同步后文档不存在');
        }
        
        const data = doc.data();
        const actualCount = data.schools?.length || 0;
        
        if (actualCount !== expectedCount) {
            throw new Error(`学校数量不匹配: 期望 ${expectedCount}, 实际 ${actualCount}`);
        }
        
        // 验证数据完整性
        for (let i = 0; i < Math.min(5, actualCount); i++) {
            const school = data.schools[i];
            if (!school.id || !school.name || !school.chineseName) {
                throw new Error(`学校 ${i + 1} 数据不完整`);
            }
        }
        
        console.log(`✅ 同步结果验证通过: ${actualCount} 所学校`);
        return true;
        
    } catch (error) {
        console.error('❌ 同步结果验证失败:', error.message);
        syncStats.errors.push(`验证失败: ${error.message}`);
        return false;
    }
}

/**
 * 生成同步报告
 */
function generateSyncReport() {
    const endTime = new Date();
    const duration = (endTime - syncStats.startTime) / 1000;
    
    const report = {
        timestamp: endTime.toISOString(),
        duration: `${duration.toFixed(2)}秒`,
        status: syncStats.errors.length === 0 ? 'SUCCESS' : 'FAILED',
        summary: {
            totalSchools: syncStats.totalSchools,
            processedSchools: syncStats.processedSchools,
            errors: syncStats.errors.length
        },
        operations: syncStats.operations,
        quotaUsage: {
            reads: `${syncStats.operations.reads}/${CONFIG.FREE_TIER_LIMITS.MAX_DAILY_READS}`,
            writes: `${syncStats.operations.writes}/${CONFIG.FREE_TIER_LIMITS.MAX_DAILY_WRITES}`,
            readsPercentage: ((syncStats.operations.reads / CONFIG.FREE_TIER_LIMITS.MAX_DAILY_READS) * 100).toFixed(2) + '%',
            writesPercentage: ((syncStats.operations.writes / CONFIG.FREE_TIER_LIMITS.MAX_DAILY_WRITES) * 100).toFixed(2) + '%'
        },
        errors: syncStats.errors
    };
    
    return report;
}

/**
 * 发送通知（可选）
 */
async function sendNotification(report) {
    try {
        // 这里可以集成Slack、Discord、邮件等通知服务
        // 目前只输出到控制台
        
        console.log('\n📊 同步报告:');
        console.log('=' * 50);
        console.log(`状态: ${report.status}`);
        console.log(`耗时: ${report.duration}`);
        console.log(`处理学校: ${report.summary.processedSchools}/${report.summary.totalSchools}`);
        console.log(`错误数量: ${report.summary.errors}`);
        console.log(`读取操作: ${report.quotaUsage.reads} (${report.quotaUsage.readsPercentage})`);
        console.log(`写入操作: ${report.quotaUsage.writes} (${report.quotaUsage.writesPercentage})`);
        
        if (report.errors.length > 0) {
            console.log('\n❌ 错误详情:');
            report.errors.forEach((error, index) => {
                console.log(`${index + 1}. ${error}`);
            });
        }
        
        console.log('=' * 50);
        
        // 如果配置了Webhook URL，可以发送到外部服务
        if (process.env.WEBHOOK_URL) {
            console.log('📤 发送通知到Webhook...');
            // 这里可以添加HTTP请求发送通知
        }
        
    } catch (error) {
        console.error('⚠️  发送通知失败:', error.message);
    }
}

/**
 * 重试机制
 */
async function retryOperation(operation, maxRetries = CONFIG.MAX_RETRIES) {
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
        try {
            return await operation();
        } catch (error) {
            console.log(`⚠️  操作失败 (尝试 ${attempt}/${maxRetries}): ${error.message}`);
            
            if (attempt === maxRetries) {
                throw error;
            }
            
            // 指数退避延迟
            const delay = CONFIG.RETRY_DELAY * Math.pow(2, attempt - 1);
            console.log(`⏳ ${delay}ms后重试...`);
            await new Promise(resolve => setTimeout(resolve, delay));
        }
    }
}

/**
 * 清理资源
 */
async function cleanup() {
    try {
        if (admin.apps.length > 0) {
            await admin.app().delete();
            console.log('🧹 Firebase连接已清理');
        }
    } catch (error) {
        console.error('⚠️  清理资源失败:', error.message);
    }
}

/**
 * 主函数
 */
async function main() {
    console.log('🚀 GitHub到Firestore同步脚本启动');
    console.log(`📅 开始时间: ${syncStats.startTime.toISOString()}`);
    
    try {
        // 1. 初始化Firebase
        const firebaseInitialized = await retryOperation(initializeFirebase);
        if (!firebaseInitialized) {
            throw new Error('Firebase初始化失败');
        }
        
        // 2. 读取学校数据
        const schoolsData = await retryOperation(() => loadSchoolsData());
        
        // 3. 检查现有数据
        const currentData = await retryOperation(() => getCurrentFirestoreData());
        
        // 4. 检测变更
        const changeInfo = detectChanges(currentData, schoolsData);
        
        if (!changeInfo.hasChanges) {
            console.log('✅ 数据无变更，同步完成');
            const report = generateSyncReport();
            await sendNotification(report);
            return;
        }
        
        console.log(`🔄 ${changeInfo.summary}`);
        
        // 5. 同步数据
        const syncResult = await retryOperation(() => 
            syncToFirestore(schoolsData, changeInfo)
        );
        
        // 6. 验证结果
        const validationPassed = await retryOperation(() => 
            validateSyncResult(syncResult.syncedCount)
        );
        
        if (!validationPassed) {
            throw new Error('同步结果验证失败');
        }
        
        console.log('🎉 同步成功完成!');
        
    } catch (error) {
        console.error('💥 同步过程失败:', error.message);
        syncStats.errors.push(`主流程失败: ${error.message}`);
        process.exit(1);
        
    } finally {
        // 生成并发送报告
        const report = generateSyncReport();
        await sendNotification(report);
        
        // 清理资源
        await cleanup();
        
        // 设置退出码
        const exitCode = syncStats.errors.length === 0 ? 0 : 1;
        console.log(`🏁 同步脚本结束 (退出码: ${exitCode})`);
        process.exit(exitCode);
    }
}

// 处理未捕获的异常
process.on('unhandledRejection', (reason, promise) => {
    console.error('💥 未处理的Promise拒绝:', reason);
    syncStats.errors.push(`未处理异常: ${reason}`);
    process.exit(1);
});

process.on('uncaughtException', (error) => {
    console.error('💥 未捕获的异常:', error);
    syncStats.errors.push(`未捕获异常: ${error.message}`);
    process.exit(1);
});

// 优雅关闭
process.on('SIGINT', async () => {
    console.log('\n⏹️  收到中断信号，正在优雅关闭...');
    await cleanup();
    process.exit(0);
});

process.on('SIGTERM', async () => {
    console.log('\n⏹️  收到终止信号，正在优雅关闭...');
    await cleanup();
    process.exit(0);
});

// 启动脚本
if (require.main === module) {
    main();
}

module.exports = {
    main,
    initializeFirebase,
    loadSchoolsData,
    getCurrentFirestoreData,
    detectChanges,
    validateSchoolData,
    syncToFirestore,
    validateSyncResult,
    generateSyncReport
};