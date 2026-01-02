# 设置指南 - 免费云服务基础设施

本指南将帮助你设置完全免费的GitHub + Firebase基础设施。

## 🔥 Firebase设置

### 1. 创建Firebase项目

1. 访问 [Firebase Console](https://console.firebase.google.com/)
2. 点击"创建项目"
3. 输入项目名称：`suzhou-schools-app`
4. 禁用Google Analytics（节省配额）
5. 创建项目

### 2. 启用Firestore数据库

1. 在Firebase控制台中，点击"Firestore Database"
2. 点击"创建数据库"
3. 选择"以测试模式启动"（稍后会更新安全规则）
4. 选择服务器位置：`asia-east1`（香港，距离较近）

### 3. 创建服务账户

1. 进入"项目设置" > "服务账户"
2. 点击"生成新的私钥"
3. 下载JSON文件（保存好，稍后需要用到）

### 4. 配置安全规则

1. 在Firestore中点击"规则"
2. 复制 `firestore.rules` 文件内容
3. 发布规则

## 📁 GitHub设置

### 1. 创建数据仓库

1. 在GitHub上创建新仓库：`suzhou-school-data`
2. 设为公开仓库（免费）
3. 初始化README

### 2. 上传数据文件

将以下文件上传到仓库：
- `schools.json` - 学校数据
- `sync-script.js` - 同步脚本
- `.github/workflows/sync-to-firestore.yml` - GitHub Actions工作流
- `README.md` - 说明文档

### 3. 配置Secrets

在GitHub仓库设置中添加以下Secrets：

1. `FIREBASE_SERVICE_ACCOUNT`
   - 值：完整的Firebase服务账户JSON内容
   
2. `FIREBASE_PROJECT_ID`
   - 值：你的Firebase项目ID

### 4. 测试自动同步

1. 修改 `schools.json` 文件
2. 提交并推送到main分支
3. 检查Actions标签页，确认工作流运行成功
4. 在Firestore中验证数据已同步

## 📊 免费层限额

### Firebase Firestore免费层
- **存储**: 1 GiB
- **读取**: 50,000 次/天
- **写入**: 20,000 次/天
- **删除**: 20,000 次/天

### GitHub免费层
- **Actions**: 2,000分钟/月
- **存储**: 500MB
- **带宽**: 1GB/月

## 🔧 配置验证

运行以下检查确保设置正确：

### 1. GitHub仓库检查
- [ ] 仓库是公开的
- [ ] 包含所有必要文件
- [ ] Secrets已正确配置
- [ ] Actions工作流可以运行

### 2. Firebase检查
- [ ] Firestore数据库已创建
- [ ] 安全规则已配置
- [ ] 服务账户有正确权限
- [ ] 数据已成功同步

### 3. 数据访问测试
```bash
# 测试GitHub数据访问
curl https://raw.githubusercontent.com/YOUR_USERNAME/suzhou-school-data/main/schools.json

# 应该返回完整的学校数据JSON
```

## 🚨 常见问题

### Q: GitHub Actions失败
**A**: 检查Secrets配置，确保Firebase服务账户JSON格式正确

### Q: Firestore写入失败
**A**: 检查服务账户权限，确保有Firestore写入权限

### Q: 数据格式错误
**A**: 验证schools.json格式，使用JSON验证工具检查语法

### Q: 超出免费限额
**A**: 监控使用量，优化缓存策略，减少不必要的读写操作

## 📈 监控和维护

### 使用量监控
- 定期检查Firebase使用量
- 监控GitHub Actions运行时间
- 设置告警阈值

### 数据维护
- 定期备份数据
- 验证数据完整性
- 更新版本号

## 🎯 下一步

设置完成后，你可以：
1. 开始开发iOS应用的数据服务层
2. 测试数据同步功能
3. 添加更多学校数据
4. 配置监控和告警