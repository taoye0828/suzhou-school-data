#!/usr/bin/env node

/**
 * 数据验证脚本
 * 验证schools.json文件的格式和内容完整性
 */

const fs = require('fs').promises;
const path = require('path');

// 验证配置
const VALIDATION_CONFIG = {
    REQUIRED_FIELDS: ['id', 'name', 'chineseName', 'address', 'phone', 'website', 'description', 'features', 'admissionInfo'],
    OPTIONAL_FIELDS: ['imageURL', 'lastYearScoreLine', 'undergraduateAdmissionRate', 'selfEnrollmentPolicy'],
    COORDINATE_RANGES: {
        latitude: { min: -90, max: 90 },
        longitude: { min: -180, max: 180 }
    },
    ADMISSION_RATE_RANGE: { min: 0, max: 1 },
    MAX_STRING_LENGTH: 1000,
    MAX_ARRAY_LENGTH: 20
};

// 验证统计
let validationStats = {
    totalSchools: 0,
    validSchools: 0,
    errors: [],
    warnings: []
};

/**
 * 验证学校数据结构
 */
function validateSchoolStructure(school, index) {
    const errors = [];
    const warnings = [];
    
    // 检查必填字段
    for (const field of VALIDATION_CONFIG.REQUIRED_FIELDS) {
        if (!school.hasOwnProperty(field)) {
            errors.push(`缺少必填字段: ${field}`);
        } else if (school[field] === null || school[field] === undefined) {
            errors.push(`必填字段不能为空: ${field}`);
        } else if (typeof school[field] === 'string' && school[field].trim() === '') {
            errors.push(`必填字段不能为空字符串: ${field}`);
        }
    }
    
    // 检查字段类型
    if (school.id && typeof school.id !== 'string') {
        errors.push('id字段必须是字符串');
    }
    
    if (school.name && typeof school.name !== 'string') {
        errors.push('name字段必须是字符串');
    }
    
    if (school.chineseName && typeof school.chineseName !== 'string') {
        errors.push('chineseName字段必须是字符串');
    }
    
    if (school.features && !Array.isArray(school.features)) {
        errors.push('features字段必须是数组');
    }
    
    // 检查位置信息
    if (!school.location) {
        errors.push('缺少location字段');
    } else {
        if (typeof school.location !== 'object') {
            errors.push('location字段必须是对象');
        } else {
            if (typeof school.location.latitude !== 'number') {
                errors.push('latitude必须是数字');
            } else if (school.location.latitude < VALIDATION_CONFIG.COORDINATE_RANGES.latitude.min || 
                      school.location.latitude > VALIDATION_CONFIG.COORDINATE_RANGES.latitude.max) {
                errors.push(`latitude超出有效范围 (${VALIDATION_CONFIG.COORDINATE_RANGES.latitude.min} - ${VALIDATION_CONFIG.COORDINATE_RANGES.latitude.max})`);
            }
            
            if (typeof school.location.longitude !== 'number') {
                errors.push('longitude必须是数字');
            } else if (school.location.longitude < VALIDATION_CONFIG.COORDINATE_RANGES.longitude.min || 
                      school.location.longitude > VALIDATION_CONFIG.COORDINATE_RANGES.longitude.max) {
                errors.push(`longitude超出有效范围 (${VALIDATION_CONFIG.COORDINATE_RANGES.longitude.min} - ${VALIDATION_CONFIG.COORDINATE_RANGES.longitude.max})`);
            }
        }
    }
    
    // 检查录取率
    if (school.undergraduateAdmissionRate !== null && school.undergraduateAdmissionRate !== undefined) {
        if (typeof school.undergraduateAdmissionRate !== 'number') {
            errors.push('undergraduateAdmissionRate必须是数字');
        } else if (school.undergraduateAdmissionRate < VALIDATION_CONFIG.ADMISSION_RATE_RANGE.min || 
                  school.undergraduateAdmissionRate > VALIDATION_CONFIG.ADMISSION_RATE_RANGE.max) {
            errors.push(`undergraduateAdmissionRate超出有效范围 (${VALIDATION_CONFIG.ADMISSION_RATE_RANGE.min} - ${VALIDATION_CONFIG.ADMISSION_RATE_RANGE.max})`);
        }
    }
    
    // 检查字符串长度
    const stringFields = ['name', 'chineseName', 'address', 'phone', 'website', 'description', 'admissionInfo'];
    for (const field of stringFields) {
        if (school[field] && typeof school[field] === 'string' && 
            school[field].length > VALIDATION_CONFIG.MAX_STRING_LENGTH) {
            warnings.push(`${field}字段过长 (${school[field].length} > ${VALIDATION_CONFIG.MAX_STRING_LENGTH})`);
        }
    }
    
    // 检查数组长度
    if (school.features && Array.isArray(school.features) && 
        school.features.length > VALIDATION_CONFIG.MAX_ARRAY_LENGTH) {
        warnings.push(`features数组过长 (${school.features.length} > ${VALIDATION_CONFIG.MAX_ARRAY_LENGTH})`);
    }
    
    // 检查URL格式
    const urlFields = ['website', 'imageURL'];
    for (const field of urlFields) {
        if (school[field] && typeof school[field] === 'string') {
            try {
                new URL(school[field]);
            } catch (error) {
                errors.push(`${field}不是有效的URL格式`);
            }
        }
    }
    
    // 检查电话号码格式
    if (school.phone && typeof school.phone === 'string') {
        const phoneRegex = /^[\d\-\+\(\)\s]+$/;
        if (!phoneRegex.test(school.phone)) {
            warnings.push('phone字段格式可能不正确');
        }
    }
    
    return { errors, warnings };
}

/**
 * 验证数据唯一性
 */
function validateDataUniqueness(schools) {
    const errors = [];
    const ids = new Set();
    const names = new Set();
    
    for (let i = 0; i < schools.length; i++) {
        const school = schools[i];
        
        // 检查ID唯一性
        if (school.id) {
            if (ids.has(school.id)) {
                errors.push(`重复的学校ID: ${school.id} (位置: ${i + 1})`);
            } else {
                ids.add(school.id);
            }
        }
        
        // 检查名称唯一性
        if (school.name) {
            if (names.has(school.name)) {
                errors.push(`重复的学校名称: ${school.name} (位置: ${i + 1})`);
            } else {
                names.add(school.name);
            }
        }
    }
    
    return errors;
}

/**
 * 验证数据完整性
 */
function validateDataIntegrity(data) {
    const errors = [];
    const warnings = [];
    
    // 检查根级字段
    if (!data.version) {
        errors.push('缺少version字段');
    } else if (typeof data.version !== 'string') {
        errors.push('version字段必须是字符串');
    }
    
    if (!data.lastUpdated) {
        errors.push('缺少lastUpdated字段');
    } else if (typeof data.lastUpdated !== 'string') {
        errors.push('lastUpdated字段必须是字符串');
    } else {
        // 验证日期格式
        const date = new Date(data.lastUpdated);
        if (isNaN(date.getTime())) {
            errors.push('lastUpdated不是有效的日期格式');
        } else {
            // 检查日期是否过于久远或未来
            const now = new Date();
            const oneYearAgo = new Date(now.getFullYear() - 1, now.getMonth(), now.getDate());
            const oneYearLater = new Date(now.getFullYear() + 1, now.getMonth(), now.getDate());
            
            if (date < oneYearAgo) {
                warnings.push('lastUpdated日期过于久远');
            } else if (date > oneYearLater) {
                warnings.push('lastUpdated日期在未来');
            }
        }
    }
    
    if (!data.schools) {
        errors.push('缺少schools字段');
    } else if (!Array.isArray(data.schools)) {
        errors.push('schools字段必须是数组');
    } else if (data.schools.length === 0) {
        warnings.push('schools数组为空');
    }
    
    return { errors, warnings };
}

/**
 * 验证地理分布
 */
function validateGeographicDistribution(schools) {
    const warnings = [];
    const locations = schools
        .filter(school => school.location && 
                typeof school.location.latitude === 'number' && 
                typeof school.location.longitude === 'number')
        .map(school => ({
            lat: school.location.latitude,
            lng: school.location.longitude,
            name: school.name
        }));
    
    if (locations.length === 0) {
        warnings.push('没有有效的地理位置信息');
        return warnings;
    }
    
    // 检查是否所有学校都在同一个点
    const firstLocation = locations[0];
    const allSameLocation = locations.every(loc => 
        Math.abs(loc.lat - firstLocation.lat) < 0.001 && 
        Math.abs(loc.lng - firstLocation.lng) < 0.001
    );
    
    if (allSameLocation && locations.length > 1) {
        warnings.push('所有学校位置相同，可能存在数据问题');
    }
    
    // 检查是否有学校位置过于接近
    for (let i = 0; i < locations.length; i++) {
        for (let j = i + 1; j < locations.length; j++) {
            const distance = calculateDistance(
                locations[i].lat, locations[i].lng,
                locations[j].lat, locations[j].lng
            );
            
            if (distance < 0.1) { // 小于100米
                warnings.push(`学校位置过于接近: ${locations[i].name} 和 ${locations[j].name} (距离: ${(distance * 1000).toFixed(0)}米)`);
            }
        }
    }
    
    return warnings;
}

/**
 * 计算两点间距离（公里）
 */
function calculateDistance(lat1, lng1, lat2, lng2) {
    const R = 6371; // 地球半径（公里）
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLng = (lng2 - lng1) * Math.PI / 180;
    const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
              Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
              Math.sin(dLng/2) * Math.sin(dLng/2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    return R * c;
}

/**
 * 生成验证报告
 */
function generateValidationReport() {
    const report = {
        timestamp: new Date().toISOString(),
        summary: {
            totalSchools: validationStats.totalSchools,
            validSchools: validationStats.validSchools,
            invalidSchools: validationStats.totalSchools - validationStats.validSchools,
            errorCount: validationStats.errors.length,
            warningCount: validationStats.warnings.length,
            validationRate: validationStats.totalSchools > 0 ? 
                ((validationStats.validSchools / validationStats.totalSchools) * 100).toFixed(2) + '%' : '0%'
        },
        errors: validationStats.errors,
        warnings: validationStats.warnings
    };
    
    return report;
}

/**
 * 主验证函数
 */
async function validateSchoolsData(filePath = 'schools.json') {
    console.log('🔍 开始验证学校数据...');
    console.log(`📁 文件路径: ${filePath}`);
    
    try {
        // 读取文件
        const fileContent = await fs.readFile(filePath, 'utf8');
        let data;
        
        try {
            data = JSON.parse(fileContent);
        } catch (parseError) {
            validationStats.errors.push(`JSON解析失败: ${parseError.message}`);
            throw new Error('JSON格式错误');
        }
        
        // 验证数据完整性
        const integrityResult = validateDataIntegrity(data);
        validationStats.errors.push(...integrityResult.errors);
        validationStats.warnings.push(...integrityResult.warnings);
        
        if (!data.schools || !Array.isArray(data.schools)) {
            throw new Error('数据结构无效');
        }
        
        validationStats.totalSchools = data.schools.length;
        console.log(`📊 总学校数: ${validationStats.totalSchools}`);
        
        // 验证每所学校
        for (let i = 0; i < data.schools.length; i++) {
            const school = data.schools[i];
            const schoolResult = validateSchoolStructure(school, i);
            
            if (schoolResult.errors.length === 0) {
                validationStats.validSchools++;
            } else {
                schoolResult.errors.forEach(error => {
                    validationStats.errors.push(`学校 ${i + 1} (${school.name || 'unknown'}): ${error}`);
                });
            }
            
            schoolResult.warnings.forEach(warning => {
                validationStats.warnings.push(`学校 ${i + 1} (${school.name || 'unknown'}): ${warning}`);
            });
        }
        
        // 验证数据唯一性
        const uniquenessErrors = validateDataUniqueness(data.schools);
        validationStats.errors.push(...uniquenessErrors);
        
        // 验证地理分布
        const geoWarnings = validateGeographicDistribution(data.schools);
        validationStats.warnings.push(...geoWarnings);
        
        console.log(`✅ 有效学校: ${validationStats.validSchools}/${validationStats.totalSchools}`);
        console.log(`❌ 错误数量: ${validationStats.errors.length}`);
        console.log(`⚠️  警告数量: ${validationStats.warnings.length}`);
        
    } catch (error) {
        console.error('💥 验证过程失败:', error.message);
        validationStats.errors.push(`验证失败: ${error.message}`);
    }
    
    return generateValidationReport();
}

/**
 * 主函数
 */
async function main() {
    const filePath = process.argv[2] || 'schools.json';
    
    console.log('🚀 学校数据验证脚本启动');
    console.log('=' * 50);
    
    const report = await validateSchoolsData(filePath);
    
    // 输出报告
    console.log('\n📊 验证报告:');
    console.log('=' * 50);
    console.log(`验证时间: ${report.timestamp}`);
    console.log(`总学校数: ${report.summary.totalSchools}`);
    console.log(`有效学校: ${report.summary.validSchools}`);
    console.log(`无效学校: ${report.summary.invalidSchools}`);
    console.log(`验证通过率: ${report.summary.validationRate}`);
    console.log(`错误数量: ${report.summary.errorCount}`);
    console.log(`警告数量: ${report.summary.warningCount}`);
    
    if (report.errors.length > 0) {
        console.log('\n❌ 错误详情:');
        report.errors.forEach((error, index) => {
            console.log(`${index + 1}. ${error}`);
        });
    }
    
    if (report.warnings.length > 0) {
        console.log('\n⚠️  警告详情:');
        report.warnings.forEach((warning, index) => {
            console.log(`${index + 1}. ${warning}`);
        });
    }
    
    console.log('=' * 50);
    
    // 设置退出码
    const exitCode = report.errors.length === 0 ? 0 : 1;
    console.log(`🏁 验证完成 (退出码: ${exitCode})`);
    
    if (require.main === module) {
        process.exit(exitCode);
    }
    
    return report;
}

// 如果直接运行此文件，执行验证
if (require.main === module) {
    main();
}

module.exports = {
    validateSchoolsData,
    validateSchoolStructure,
    validateDataUniqueness,
    validateDataIntegrity,
    validateGeographicDistribution,
    generateValidationReport
};