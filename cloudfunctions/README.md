# 云函数部署

环境 ID：`ciyi-01-d6gg2deau1c856e76`

需要在微信开发者工具里分别部署：

0. 先在开发者工具里选择云环境：右键 `cloudfunctions` 根目录 → **选择云环境**，选 `ciyi-01-d6gg2deau1c856e76`；如果列表里没有，说明当前登录账号 / AppID 与这个环境不匹配
1. 右键 `cloudfunctions/login` → **上传并部署：云端安装依赖**
2. 右键 `cloudfunctions/syncProgress` → **上传并部署：云端安装依赖**

> 如果右键没有「选择云环境」，先完全退出开发者工具再重新打开项目，让 `project.config.json` 里的 `cloudfunctionRoot` 生效。云环境必须属于当前小程序 AppID `wx2aecf3ad971f1e01`。

部署后首次调用会尝试创建 `users`、`user_progress` 集合；如果控制台权限不允许自动创建，手动在云开发控制台建这两个集合即可。

当前只同步：

- 当前/最近词书
- 单词学习状态
- 今日计划、历史、连续天数、错词、设置

家庭词库和录音暂不进入云端，仍保存在本机。
