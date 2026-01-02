# 苏州高中地标 - 学校数据仓库

这个仓库存储苏州高中地标应用的学校数据，并自动同步到Firebase Firestore。

## 📁 文件结构

```
school-data-repo/
├── schools.json              # 主要学校数据文件
├── sync-script.js           # Firestore同步脚本
├── .github/workflows/       # GitHub Actions工作流
│   └── sync-to-firestore.yml
├── images/                  # 学校图片资源（可选）
└── README.md               # 说明文档
```

## 🏫 数据格式

`schools.json` 文件包含以下结构：

```json
{
  "version": "1.0.0",
  "lastUpdated": "2024-12-20T10:00:00Z",
  "metadata": {
    "totalSchools": 10,
    "dataSource": "苏州高中地标应用"
  },
  "schools": [
    {
      "id": "唯一标识符",
      "name": "英文名称",
      "chineseName": "中文名称",
      "address": "详细地址",
      "phone": "联系电话",
      "website": "官方网站",
      "description": "学校描述",
      "features": ["特色标签"],
      "admissionInfo": "招生信息",
      "imageURL": "学校图片URL",
      "lastYearScoreLine": "录取分数线",
      "undergraduateAdmissionRate": 0.95,
      "selfEnrollmentPolicy": "自主招生政策",
      "location": {
        "latitude": 31.2990,
        "longitude": 120.5853
      }
    }
  ]
}
```

## 🔄 自动同步

当 `schools.json` 文件被修改并推送到 `main` 分支时，GitHub Actions会自动：

1. 检测文件变更
2. 运行同步脚本
3. 将数据更新到Firebase Firestore
4. 优化免费层使用（单文档存储，减少读写次数）

## 🛠️ 手动管理

### 添加新学校

1. 编辑 `schools.json` 文件
2. 在 `schools` 数组中添加新的学校对象
3. 更新 `metadata.totalSchools` 计数
4. 提交并推送更改

### 修改现有学校信息

1. 在 `schools.json` 中找到对应的学校记录
2. 修改需要更新的字段
3. 更新 `lastUpdated` 时间戳
4. 提交并推送更改

### 删除学校

1. 从 `schools` 数组中移除对应记录
2. 更新 `metadata.totalSchools` 计数
3. 提交并推送更改

## 🔧 配置要求

为了使自动同步正常工作，需要在GitHub仓库设置中配置以下Secrets：

- `FIREBASE_SERVICE_ACCOUNT`: Firebase服务账户JSON密钥
- `FIREBASE_PROJECT_ID`: Firebase项目ID

## 📊 免费层优化

本方案针对Firebase免费层进行了优化：

- **存储优化**: 使用单个文档存储所有学校数据
- **读取优化**: 应用端优先使用本地缓存
- **写入优化**: 只在数据真正变更时才执行写入
- **监控**: 自动记录使用统计，避免超出限额

## 🚀 使用方式

### 在iOS应用中获取数据

```swift
// 直接从GitHub获取（主要数据源）
let url = "https://raw.githubusercontent.com/username/school-data/main/schools.json"

// 从Firestore获取（缓存/备用）
// 通过FirebaseManager类访问
```

## 📝 版本控制

- 每次重大更新时增加版本号
- 保持向后兼容性
- 记录变更日志

## 🤝 贡献指南

1. Fork此仓库
2. 创建功能分支
3. 提交更改
4. 创建Pull Request

## 📄 许可证

本项目采用MIT许可证。