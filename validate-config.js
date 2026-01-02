#!/usr/bin/env node

/**
 * 配置验证工具
 * 用于验证GitHub仓库和Firebase配置的命令行工具
 */

const https = require('https');
const fs = require('fs');
const path = require('path');

// 配置
const CONFIG = {
    githubDataURL: 'https://raw.githubusercontent.com/username/suzhou-school-data/main/schools.json',
    requiredFiles: ['schools.json', 'sync-script.js', '.github/workflows/sync-to-firestore.yml'],
    requiredSchoolFields: ['id', 'name', 'chineseName', 'address', 'phone', 'website', 'description', 'features', 'admissionInfo', 'location'],
    suzhouCoordinates: {
        latMin: 30.5,
        latMax: 32.0,
        lngMin: 119.5,
        lngMax: 121.5
    }
};

// 验证结果
let validationResults = [];
let hasErrors = false;

// 工具函数
function log(level, category, message, details = null) {
    const timestamp = new Date().toISOString();
    const result = {
        timestamp,
        level,
        category,
        message,
        details
    };
    
    validationResults.push(result);
    
    const icon = {
        'SUCCESS': '✅',
        'ERROR': '❌',
        'WARNING': '⚠️',
        'INFO': 'ℹ️'
    }[level] || '•';
    
    console.log(`${icon} [${category}] ${message}`);
    if (details) {
        console.log(`   ${details}`);
    }
    
    if (level === 'ERROR') {
        hasErrors = true;
    }
}

// GitHub仓库验证
async function validateGitHubRepository() {
    log('INFO', 'GitHub', '开始验证GitHub仓库配置...');
    
    try {
        // 验证数据文件访问
        const data = await fetchGitHubData();
        log('SUCCESS', 'GitHub', 'GitHub仓库访问正常');
        
        // 验证数据格式
        await validateDataFormat(data);
        
    } catch (error) {
        log('ERROR', 'GitHub', 'GitHub仓库访问失败', error.message);
    }
}

function fetchGitHubData() {
    return new Promise((resolve, reject) => {
        https.get(CONFIG.githubDataURL, (res) => {
            if (res.statusCode !== 200) {
                reject(new Error(`HTTP ${res.statusCode}: ${res.statusMessage}`));
                return;
            }
            
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try {
                    const jsonData = JSON.parse(data);
                    resolve(jsonData);
                } catch (error) {
                    reject(new Error(`JSON解析失败: ${error.message}`));
                }
            });
        }).on('error', reject);
    });
}

async function validateDataFormat(data) {
    log('INFO', 'GitHub', '验证数据格式...');
    
    // 验证根级字段
    const requiredRootFields = ['version', 'lastUpdated', 'metadata', 'schools'];
    for (const field of requiredRootFields) {
        if (!data[field]) {
            log('ERROR', 'GitHub', `缺少必需字段: ${field}`);
            return;
        }
    }
    
    // 验证学校数据
    if (!Array.isArray(data.schools)) {
        log('ERROR', 'GitHub', 'schools字段必须是数组');
        return;
    }
    
    if (data.schools.length === 0) {
        log('WARNING', 'GitHub', '学校数据为空');
        return;
    }
    
    log('SUCCESS', 'GitHub', `数据格式正确，包含${data.schools.length}所学校`);
    
    // 验证学校数据完整性
    await validateSchoolData(data.schools);
    
    // 验证元数据一致性
    if (data.metadata.totalSchools !== data.schools.length) {
        log('WARNING', 'GitHub', '元数据中的学校数量与实际数量不符', 
            `元数据: ${data.metadata.totalSchools}, 实际: ${data.schools.length}`);
    }
}

async function validateSchoolData(schools) {
    log('INFO', 'GitHub', '验证学校数据完整性...');
    
    const schoolIds = new Set();
    let validSchools = 0;
    
    for (let i = 0; i < schools.length; i++) {
        const school = schools[i];
        const schoolIndex = i + 1;
        
        // 验证必需字段
        let schoolValid = true;
        for (const field of CONFIG.requiredSchoolFields) {
            if (!school[field]) {
                log('ERROR', 'GitHub', `学校${schoolIndex}缺少必需字段: ${field}`);
                schoolValid = false;
            }
        }
        
        // 验证ID唯一性
        if (school.id) {
            if (schoolIds.has(school.id)) {
                log('ERROR', 'GitHub', `学校${schoolIndex}的ID重复: ${school.id}`);
                schoolValid = false;
            } else {
                schoolIds.add(school.id);
            }
        }
        
        // 验证坐标
        if (school.location) {
            const { latitude, longitude } = school.location;
            if (typeof latitude !== 'number' || typeof longitude !== 'number') {
                log('ERROR', 'GitHub', `学校${schoolIndex}坐标格式错误`);
                schoolValid = false;
            } else {
                const { latMin, latMax, lngMin, lngMax } = CONFIG.suzhouCoordinates;
                if (latitude < latMin || latitude > latMax || longitude < lngMin || longitude > lngMax) {
                    log('WARNING', 'GitHub', `学校${schoolIndex}坐标超出苏州地区范围`, 
                        `坐标: ${latitude}, ${longitude}`);
                }
            }
        }
        
        if (schoolValid) {
            validSchools++;
        }
    }
    
    log('SUCCESS', 'GitHub', `学校数据验证完成: ${validSchools}/${schools.length}所学校数据有效`);
}

// 本地文件验证
async function validateLocalFiles() {
    log('INFO', 'Local', '验证本地文件...');
    
    for (const file of CONFIG.requiredFiles) {
        if (fs.existsSync(file)) {
            log('SUCCESS', 'Local', `文件存在: ${file}`);
            
            // 验证文件内容
            if (file.endsWith('.json')) {
                try {
                    const content = fs.readFileSync(file, 'utf8');
                    JSON.parse(content);
                    log('SUCCESS', 'Local', `JSON文件格式正确: ${file}`);
                } catch (error) {
                    log('ERROR', 'Local', `JSON文件格式错误: ${file}`, error.message);
                }
            }
        } else {
            log('ERROR', 'Local', `文件不存在: ${file}`);
        }
    }
}

// Firebase配置验证
async function validateFirebaseConfig() {
    log('INFO', 'Firebase', '验证Firebase配置...');
    
    // 检查环境变量
    const requiredEnvVars = ['FIREBASE_SERVICE_ACCOUNT', 'FIREBASE_PROJECT_ID'];
    for (const envVar of requiredEnvVars) {
        if (process.env[envVar]) {
            log('SUCCESS', 'Firebase', `环境变量已设置: ${envVar}`);
        } else {
            log('WARNING', 'Firebase', `环境变量未设置: ${envVar}`, 
                '在GitHub Actions中需要配置此环境变量');
        }
    }
    
    // 验证服务账户JSON格式
    if (process.env.FIREBASE_SERVICE_ACCOUNT) {
        try {
            const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
            const requiredFields = ['type', 'project_id', 'private_key', 'client_email'];
            
            let validServiceAccount = true;
            for (const field of requiredFields) {
                if (!serviceAccount[field]) {
                    log('ERROR', 'Firebase', `服务账户JSON缺少字段: ${field}`);
                    validServiceAccount = false;
                }
            }
            
            if (validServiceAccount) {
                log('SUCCESS', 'Firebase', '服务账户JSON格式正确');
            }
        } catch (error) {
            log('ERROR', 'Firebase', '服务账户JSON格式错误', error.message);
        }
    }
}

// 网络配置验证
async function validateNetworkConfig() {
    log('INFO', 'Network', '验证网络配置...');
    
    // 验证URL格式
    try {
        new URL(CONFIG.githubDataURL);
        log('SUCCESS', 'Network', 'GitHub数据URL格式正确');
    } catch (error) {
        log('ERROR', 'Network', 'GitHub数据URL格式错误', error.message);
    }
}

// 生成验证报告
function generateReport() {
    const report = {
        timestamp: new Date().toISOString(),
        summary: {
            total: validationResults.length,
            success: validationResults.filter(r => r.level === 'SUCCESS').length,
            errors: validationResults.filter(r => r.level === 'ERROR').length,
            warnings: validationResults.filter(r => r.level === 'WARNING').length,
            info: validationResults.filter(r => r.level === 'INFO').length
        },
        results: validationResults
    };
    
    // 保存报告
    fs.writeFileSync('validation-report.json', JSON.stringify(report, null, 2));
    
    console.log('\n📊 验证报告:');
    console.log(`   总计: ${report.summary.total} 项检查`);
    console.log(`   成功: ${report.summary.success} 项`);
    console.log(`   错误: ${report.summary.errors} 项`);
    console.log(`   警告: ${report.summary.warnings} 项`);
    console.log(`   信息: ${report.summary.info} 项`);
    console.log(`\n📄 详细报告已保存到: validation-report.json`);
    
    return report;
}

// 主函数
async function main() {
    console.log('🚀 开始配置验证...\n');
    
    try {
        await validateLocalFiles();
        await validateGitHubRepository();
        await validateFirebaseConfig();
        await validateNetworkConfig();
        
        const report = generateReport();
        
        if (hasErrors) {
            console.log('\n❌ 验证失败，请修复上述错误');
            process.exit(1);
        } else {
            console.log('\n✅ 验证通过，配置正确');
            process.exit(0);
        }
        
    } catch (error) {
        console.error('\n💥 验证过程中发生未预期的错误:', error);
        process.exit(1);
    }
}

// 运行验证
if (require.main === module) {
    main();
}

module.exports = {
    validateGitHubRepository,
    validateLocalFiles,
    validateFirebaseConfig,
    validateNetworkConfig
};