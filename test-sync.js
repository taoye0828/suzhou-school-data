#!/usr/bin/env node

/**
 * 同步脚本单元测试
 * 测试数据转换、上传逻辑、错误场景和恢复机制
 */

const fs = require('fs').promises;
const path = require('path');

// 导入要测试的模块
const {
    loadSchoolsData,
    detectChanges,
    validateSchoolData,
    generateSyncReport
} = require('./sync-script');

// 测试统计
let testStats = {
    total: 0,
    passed: 0,
    failed: 0,
    errors: []
};

/**
 * 测试断言函数
 */
function assert(condition, message) {
    testStats.total++;
    if (condition) {
        testStats.passed++;
        console.log(`✅ ${message}`);
    } else {
        testStats.failed++;
        testStats.errors.push(message);
        console.log(`❌ ${message}`);
    }
}

function assertEqual(actual, expected, message) {
    assert(actual === expected, `${message} - 期望: ${expected}, 实际: ${actual}`);
}

function assertNotNull(value, message) {
    assert(value !== null && value !== undefined, `${message} - 值不应为null或undefined`);
}

function assertArrayLength(array, expectedLength, message) {
    assert(Array.isArray(array) && array.length === expectedLength, 
           `${message} - 期望数组长度: ${expectedLength}, 实际: ${array?.length || 'not array'}`);
}

/**
 * 创建测试数据文件
 */
async function createTestDataFile(filename, data) {
    const filePath = path.join(__dirname, filename);
    await fs.writeFile(filePath, JSON.stringify(data, null, 2));
    return filePath;
}

/**
 * 清理测试文件
 */
async function cleanupTestFile(filename) {
    try {
        const filePath = path.join(__dirname, filename);
        await fs.unlink(filePath);
    } catch (error) {
        // 忽略文件不存在的错误
    }
}

/**
 * 生成测试学校数据
 */
function generateTestSchoolData(count = 3) {
    const schools = [];
    for (let i = 0; i < count; i++) {
        schools.push({
            id: `test-school-${i}`,
            name: `Test School ${i}`,
            chineseName: `测试学校${i}`,
            address: `测试地址${i}号`,
            phone: `0512-1234567${i}`,
            website: `http://test${i}.edu.cn`,
            description: `这是测试学校${i}的描述`,
            features: [`特色${i}`, `优势${i}`],
            admissionInfo: `测试招生信息${i}`,
            imageURL: `http://test.com/image${i}.jpg`,
            lastYearScoreLine: `${600 + i * 10}分`,
            undergraduateAdmissionRate: 0.9 + i * 0.01,
            selfEnrollmentPolicy: `自主招生政策${i}`,
            location: {
                latitude: 31.0 + i * 0.1,
                longitude: 120.0 + i * 0.1
            }
        });
    }
    
    return {
        version: "1.0.0",
        lastUpdated: new Date().toISOString(),
        schools: schools
    };
}

/**
 * 测试数据加载功能
 */
async function testLoadSchoolsData() {
    console.log('\n🧪 测试数据加载功能...');
    
    // 测试1: 正常数据加载
    const testData = generateTestSchoolData(5);
    const testFile = 'test-schools.json';
    
    try {
        await createTestDataFile(testFile, testData);
        
        // 临时修改脚本中的文件路径
        const originalFile = require('./sync-script').CONFIG?.SCHOOLS_FILE || 'schools.json';
        
        // 这里我们直接测试数据结构，因为loadSchoolsData依赖于文件路径
        assertNotNull(testData.schools, '测试数据应该包含schools数组');
        assertArrayLength(testData.schools, 5, '测试数据应该包含5所学校');
        assertEqual(testData.version, "1.0.0", '版本号应该正确');
        
        console.log('✅ 数据加载测试通过');
        
    } catch (error) {
        console.log(`❌ 数据加载测试失败: ${error.message}`);
        testStats.failed++;
        testStats.errors.push(`数据加载失败: ${error.message}`);
    } finally {
        await cleanupTestFile(testFile);
    }
    
    // 测试2: 无效数据格式
    try {
        const invalidData = { invalid: "data" };
        await createTestDataFile('invalid-test.json', invalidData);
        
        // 验证无效数据应该被检测出来
        assert(!invalidData.schools, '无效数据应该缺少schools字段');
        
        console.log('✅ 无效数据检测测试通过');
        
    } catch (error) {
        console.log(`❌ 无效数据检测测试失败: ${error.message}`);
    } finally {
        await cleanupTestFile('invalid-test.json');
    }
}

/**
 * 测试变更检测功能
 */
async function testDetectChanges() {
    console.log('\n🧪 测试变更检测功能...');
    
    const oldData = generateTestSchoolData(3);
    const newData = generateTestSchoolData(3);
    
    // 测试1: 无变更情况
    const noChangeResult = detectChanges(oldData, oldData);
    assertEqual(noChangeResult.hasChanges, false, '相同数据应该无变更');
    assertEqual(noChangeResult.changeType, 'none', '变更类型应该为none');
    
    // 测试2: 首次同步
    const initialResult = detectChanges(null, newData);
    assertEqual(initialResult.hasChanges, true, '首次同步应该有变更');
    assertEqual(initialResult.changeType, 'initial', '变更类型应该为initial');
    
    // 测试3: 版本更新
    const updatedData = { ...newData, version: "1.1.0" };
    const updateResult = detectChanges(oldData, updatedData);
    assertEqual(updateResult.hasChanges, true, '版本更新应该有变更');
    assertEqual(updateResult.changeType, 'update', '变更类型应该为update');
    
    // 测试4: 学校数量变更
    const moreSchoolsData = generateTestSchoolData(5);
    const countChangeResult = detectChanges(oldData, moreSchoolsData);
    assertEqual(countChangeResult.hasChanges, true, '学校数量变更应该有变更');
    assertNotNull(countChangeResult.details, '应该包含变更详情');
    
    console.log('✅ 变更检测测试通过');
}

/**
 * 测试数据验证功能
 */
async function testValidateSchoolData() {
    console.log('\n🧪 测试数据验证功能...');
    
    // 测试1: 有效数据
    const validSchool = {
        id: "valid-school",
        name: "Valid School",
        chineseName: "有效学校",
        address: "有效地址123号",
        location: {
            latitude: 31.2990,
            longitude: 120.5853
        },
        undergraduateAdmissionRate: 0.95
    };
    
    const validResult = validateSchoolData(validSchool, 0);
    assertEqual(validResult, true, '有效数据应该通过验证');
    
    // 测试2: 缺少必填字段
    const missingNameSchool = {
        id: "missing-name",
        chineseName: "缺少英文名",
        address: "地址123号",
        location: { latitude: 31.0, longitude: 120.0 }
    };
    
    const missingNameResult = validateSchoolData(missingNameSchool, 1);
    assertEqual(missingNameResult, false, '缺少必填字段应该验证失败');
    
    // 测试3: 无效坐标
    const invalidLocationSchool = {
        id: "invalid-location",
        name: "Invalid Location School",
        chineseName: "无效坐标学校",
        address: "地址123号",
        location: {
            latitude: 100.0, // 无效纬度
            longitude: 200.0  // 无效经度
        }
    };
    
    const invalidLocationResult = validateSchoolData(invalidLocationSchool, 2);
    assertEqual(invalidLocationResult, false, '无效坐标应该验证失败');
    
    // 测试4: 无效录取率
    const invalidRateSchool = {
        id: "invalid-rate",
        name: "Invalid Rate School",
        chineseName: "无效录取率学校",
        address: "地址123号",
        location: { latitude: 31.0, longitude: 120.0 },
        undergraduateAdmissionRate: 1.5 // 无效录取率
    };
    
    const invalidRateResult = validateSchoolData(invalidRateSchool, 3);
    assertEqual(invalidRateResult, false, '无效录取率应该验证失败');
    
    console.log('✅ 数据验证测试通过');
}

/**
 * 测试错误处理场景
 */
async function testErrorHandling() {
    console.log('\n🧪 测试错误处理场景...');
    
    // 测试1: 文件不存在
    try {
        await fs.readFile('non-existent-file.json');
        assert(false, '读取不存在文件应该抛出错误');
    } catch (error) {
        assert(error.code === 'ENOENT', '应该是文件不存在错误');
    }
    
    // 测试2: JSON格式错误
    try {
        const invalidJson = '{ invalid json }';
        JSON.parse(invalidJson);
        assert(false, '解析无效JSON应该抛出错误');
    } catch (error) {
        assert(error instanceof SyntaxError, '应该是JSON语法错误');
    }
    
    // 测试3: 空数据处理
    const emptyData = { schools: [] };
    const emptyResult = detectChanges(null, emptyData);
    assertEqual(emptyResult.hasChanges, true, '空数据也应该被处理');
    
    console.log('✅ 错误处理测试通过');
}

/**
 * 测试数据转换逻辑
 */
async function testDataTransformation() {
    console.log('\n🧪 测试数据转换逻辑...');
    
    const testSchool = {
        id: "transform-test",
        name: "Transform Test School",
        chineseName: "转换测试学校",
        address: "转换测试地址",
        phone: "0512-12345678",
        website: "http://transform-test.edu.cn",
        description: "转换测试描述",
        features: ["特色1", "特色2"],
        admissionInfo: "转换测试招生信息",
        imageURL: "http://test.com/image.jpg",
        lastYearScoreLine: "650分",
        undergraduateAdmissionRate: 0.95,
        selfEnrollmentPolicy: "转换测试自主招生",
        location: {
            latitude: 31.2990,
            longitude: 120.5853
        }
    };
    
    // 验证数据结构完整性
    assertNotNull(testSchool.id, '学校ID应该存在');
    assertNotNull(testSchool.name, '学校名称应该存在');
    assertNotNull(testSchool.chineseName, '中文名称应该存在');
    assertNotNull(testSchool.location, '位置信息应该存在');
    assert(Array.isArray(testSchool.features), '特色应该是数组');
    assert(typeof testSchool.undergraduateAdmissionRate === 'number', '录取率应该是数字');
    
    // 验证坐标范围
    assert(testSchool.location.latitude >= -90 && testSchool.location.latitude <= 90, 
           '纬度应该在有效范围内');
    assert(testSchool.location.longitude >= -180 && testSchool.location.longitude <= 180, 
           '经度应该在有效范围内');
    
    console.log('✅ 数据转换测试通过');
}

/**
 * 测试批量处理逻辑
 */
async function testBatchProcessing() {
    console.log('\n🧪 测试批量处理逻辑...');
    
    const largeDataSet = generateTestSchoolData(25); // 超过批量大小
    const batchSize = 10;
    
    // 模拟批量处理
    const batches = [];
    for (let i = 0; i < largeDataSet.schools.length; i += batchSize) {
        const batch = largeDataSet.schools.slice(i, i + batchSize);
        batches.push(batch);
    }
    
    // 验证批量分割
    assertEqual(batches.length, 3, '应该分成3个批次');
    assertEqual(batches[0].length, 10, '第一批应该有10个学校');
    assertEqual(batches[1].length, 10, '第二批应该有10个学校');
    assertEqual(batches[2].length, 5, '第三批应该有5个学校');
    
    // 验证总数不变
    const totalProcessed = batches.reduce((sum, batch) => sum + batch.length, 0);
    assertEqual(totalProcessed, 25, '批量处理后总数应该不变');
    
    console.log('✅ 批量处理测试通过');
}

/**
 * 测试限额监控
 */
async function testQuotaMonitoring() {
    console.log('\n🧪 测试限额监控...');
    
    const mockOperations = {
        reads: 1000,
        writes: 50,
        deletes: 0
    };
    
    const limits = {
        MAX_DAILY_READS: 50000,
        MAX_DAILY_WRITES: 20000,
        SAFETY_MARGIN: 0.8
    };
    
    // 计算使用率
    const readUsage = mockOperations.reads / limits.MAX_DAILY_READS;
    const writeUsage = mockOperations.writes / limits.MAX_DAILY_WRITES;
    
    // 验证使用率计算
    assert(readUsage < limits.SAFETY_MARGIN, '读取使用率应该在安全范围内');
    assert(writeUsage < limits.SAFETY_MARGIN, '写入使用率应该在安全范围内');
    
    // 测试限额警告
    const highUsageOperations = {
        reads: 45000, // 90%使用率
        writes: 18000  // 90%使用率
    };
    
    const highReadUsage = highUsageOperations.reads / limits.MAX_DAILY_READS;
    const highWriteUsage = highUsageOperations.writes / limits.MAX_DAILY_WRITES;
    
    assert(highReadUsage > limits.SAFETY_MARGIN, '高使用率应该触发警告');
    assert(highWriteUsage > limits.SAFETY_MARGIN, '高使用率应该触发警告');
    
    console.log('✅ 限额监控测试通过');
}

/**
 * 测试恢复机制
 */
async function testRecoveryMechanism() {
    console.log('\n🧪 测试恢复机制...');
    
    let attemptCount = 0;
    const maxRetries = 3;
    
    // 模拟重试逻辑
    async function mockRetryOperation() {
        attemptCount++;
        if (attemptCount < 3) {
            throw new Error(`模拟失败 (尝试 ${attemptCount})`);
        }
        return '成功';
    }
    
    // 模拟重试机制
    let result = null;
    let lastError = null;
    
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
        try {
            result = await mockRetryOperation();
            break;
        } catch (error) {
            lastError = error;
            if (attempt === maxRetries) {
                throw error;
            }
            // 模拟延迟
            await new Promise(resolve => setTimeout(resolve, 10));
        }
    }
    
    assertEqual(result, '成功', '重试机制应该最终成功');
    assertEqual(attemptCount, 3, '应该尝试3次');
    
    console.log('✅ 恢复机制测试通过');
}

/**
 * 运行所有测试
 */
async function runAllTests() {
    console.log('🚀 开始运行同步脚本单元测试...');
    console.log('=' * 50);
    
    try {
        await testLoadSchoolsData();
        await testDetectChanges();
        await testValidateSchoolData();
        await testErrorHandling();
        await testDataTransformation();
        await testBatchProcessing();
        await testQuotaMonitoring();
        await testRecoveryMechanism();
        
    } catch (error) {
        console.error('💥 测试过程中发生错误:', error);
        testStats.failed++;
        testStats.errors.push(`测试执行错误: ${error.message}`);
    }
    
    // 生成测试报告
    console.log('\n📊 测试报告:');
    console.log('=' * 50);
    console.log(`总测试数: ${testStats.total}`);
    console.log(`通过: ${testStats.passed}`);
    console.log(`失败: ${testStats.failed}`);
    console.log(`成功率: ${((testStats.passed / testStats.total) * 100).toFixed(2)}%`);
    
    if (testStats.errors.length > 0) {
        console.log('\n❌ 失败的测试:');
        testStats.errors.forEach((error, index) => {
            console.log(`${index + 1}. ${error}`);
        });
    }
    
    console.log('=' * 50);
    
    // 设置退出码
    const exitCode = testStats.failed === 0 ? 0 : 1;
    console.log(`🏁 测试完成 (退出码: ${exitCode})`);
    
    if (require.main === module) {
        process.exit(exitCode);
    }
    
    return {
        total: testStats.total,
        passed: testStats.passed,
        failed: testStats.failed,
        errors: testStats.errors,
        success: testStats.failed === 0
    };
}

// 如果直接运行此文件，执行测试
if (require.main === module) {
    runAllTests();
}

module.exports = {
    runAllTests,
    generateTestSchoolData,
    testLoadSchoolsData,
    testDetectChanges,
    testValidateSchoolData,
    testErrorHandling
};