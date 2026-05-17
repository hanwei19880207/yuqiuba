const https = require('https');
const fs = require('fs');

const APP_ID = 'cli_a957b3faa0b81cc3';
const APP_SECRET = 'mx7YSFifAwmzF1bHCkjmAoIqzfRKup4E';

function request(method, path, body, token) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const opts = {
      hostname: 'open.feishu.cn',
      path,
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
        ...(data ? { 'Content-Length': Buffer.byteLength(data) } : {}),
      },
    };
    const req = https.request(opts, (res) => {
      let body = '';
      res.on('data', c => body += c);
      res.on('end', () => {
        try { resolve(JSON.parse(body)); } catch { resolve(body); }
      });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

async function getToken() {
  const res = await request('POST', '/open-apis/auth/v3/tenant_access_token/internal', { app_id: APP_ID, app_secret: APP_SECRET });
  if (res.code !== 0) throw new Error('Failed to get token: ' + res.msg);
  return res.tenant_access_token;
}

async function createDocument(token, title) {
  const res = await request('POST', '/open-apis/docx/v1/documents', { title }, token);
  if (res.code !== 0) throw new Error('Failed to create doc: ' + res.msg);
  return res.data.document;
}

async function createBlock(token, docId, parentBlockId, children) {
  const res = await request('POST', `/open-apis/docx/v1/documents/${docId}/blocks/${parentBlockId}/children`, { children }, token);
  if (res.code !== 0) {
    console.error('Block creation failed:', JSON.stringify(res, null, 2));
    throw new Error('Failed to create block: ' + res.msg);
  }
  return res.data;
}

function heading(level, text) {
  return {
    block_type: level === 1 ? 3 : level === 2 ? 4 : level === 3 ? 5 : 6,
    heading: {
      elements: [{ text_run: { content: text } }],
    },
  };
}

function paragraph(text, bold) {
  const el = { text_run: { content: text } };
  if (bold) el.text_run.text_element_style = { bold: true };
  return {
    block_type: 2,
    text: { elements: [el] },
  };
}

function bulletItem(text) {
  return {
    block_type: 16,
    text: {
      elements: [{ text_run: { content: text } }],
    },
  };
}

function orderedItem(text) {
  return {
    block_type: 17,
    text: {
      elements: [{ text_run: { content: text } }],
    },
  };
}

function todoItem(text) {
  return {
    block_type: 18,
    text: {
      elements: [{ text_run: { content: text } }],
    },
  };
}

function divider() {
  return { block_type: 22 };
}

async function main() {
  console.log('正在获取 token...');
  const token = await getToken();
  console.log('Token 获取成功');

  console.log('正在创建文档...');
  const doc = await createDocument(token, '同城拼球小程序 — 企业资质发布流程');
  const docId = doc.document_id;
  console.log('文档创建成功, ID:', docId);

  const pageBlockId = doc.document_id;

  async function addBlocks(blocks) {
    const batchSize = 50;
    for (let i = 0; i < blocks.length; i += batchSize) {
      const batch = blocks.slice(i, i + batchSize);
      await createBlock(token, docId, pageBlockId, batch);
    }
  }

  console.log('正在写入内容...');

  // 一、注册企业主体小程序
  await addBlocks([
    heading(1, '一、注册企业主体小程序'),
    heading(2, '1. 准备材料'),
    bulletItem('营业执照 — 个体工商户或公司均可，需在有效期内'),
    bulletItem('法人身份证 — 正反面照片'),
    bulletItem('银行账户 — 公司用对公账户，个体户可用法人私人银行卡'),
    bulletItem('企业邮箱 — 未注册过微信公众平台的邮箱'),
    heading(2, '2. 注册流程'),
    orderedItem('打开 mp.weixin.qq.com → 点击「立即注册」→ 选择「小程序」'),
    orderedItem('填写邮箱、设置密码、邮箱验证'),
    orderedItem('主体类型选「企业」或「个体工商户」'),
    orderedItem('填写营业执照信息、法人信息'),
    orderedItem('完成对公打款验证（微信会向你的账户打一笔小额款项，1-3个工作日到账，填写打款金额来验证）'),
    orderedItem('验证通过 → 注册完成'),
    paragraph('预计耗时：注册 + 打款验证共 1-3 个工作日', true),
    divider(),
  ]);

  // 二、小程序基本设置
  await addBlocks([
    heading(1, '二、小程序基本设置'),
    heading(2, '3. 填写小程序信息'),
    paragraph('登录企业小程序后台（mp.weixin.qq.com），进入 设置 → 基本设置：'),
    bulletItem('小程序名称：同城拼球（或你想要的名字，需全平台唯一）'),
    bulletItem('小程序图标：上传 App 图标（144×144px）'),
    bulletItem('小程序简介：例如「找球友、订场地、一起打球」'),
    bulletItem('服务类目：建议选 生活服务 > 体育 或 工具 > 信息查询'),
    paragraph('注意：如果涉及在线支付功能，可能需要补充电商平台或生活服务相关类目，部分类目需要额外资质。', true),
    divider(),
  ]);

  // 三、迁移项目
  await addBlocks([
    heading(1, '三、迁移项目到企业小程序'),
    heading(2, '4. 替换 AppID'),
    orderedItem('企业小程序后台 → 开发管理 → 开发设置 → 复制 AppID'),
    orderedItem('微信开发者工具 → 右上角「详情」→ 基本信息 → 修改 AppID 为新的企业 AppID'),
    heading(2, '5. 重新开通云开发'),
    orderedItem('微信开发者工具 → 云开发控制台 → 开通云开发'),
    orderedItem('创建新的云环境，记下新的环境 ID（如 cloud1-xxxxxx）'),
    orderedItem('修改项目代码中的环境 ID：src/app.ts 中 Taro.cloud.init({ env: \'新环境ID\' })'),
    heading(2, '6. 重建数据库集合'),
    paragraph('在新云环境的数据库中，创建以下集合：'),
    bulletItem('users — 权限：仅创建者可读写 — 用户信息'),
    bulletItem('matches — 权限：所有用户可读，仅创建者可写 — 约球活动'),
    bulletItem('venues — 权限：所有用户可读，仅管理端可写 — 场馆信息'),
    bulletItem('venue_slots — 权限：所有用户可读，仅管理端可写 — 场地时段'),
    bulletItem('user_actions — 权限：仅创建者可读写 — 用户行为记录'),
    bulletItem('ratings — 权限：所有用户可读，仅创建者可写 — 球友评价'),
    bulletItem('posts — 权限：所有用户可读，仅创建者可写 — 帖子/动态'),
    bulletItem('admin_users — 权限：仅管理端可读写 — 管理员名单'),
    bulletItem('admin_sessions — 权限：仅管理端可读写 — 管理员登录会话'),
    bulletItem('orders — 权限：仅管理端可读写 — 支付订单'),
    bulletItem('platform_config — 权限：仅管理端可读写 — 平台配置（佣金等）'),
    bulletItem('wallet — 权限：仅管理端可读写 — 用户钱包'),
  ]);

  await addBlocks([
    heading(2, '7. 部署云函数'),
    paragraph('在微信开发者工具中，对 cloud/ 目录下每个云函数右键 → 上传并部署（云端安装依赖）：'),
    bulletItem('login'),
    bulletItem('match'),
    bulletItem('admin-auth'),
    bulletItem('pay-config'),
    bulletItem('pay-create-order'),
    bulletItem('pay-callback'),
    bulletItem('pay-refund'),
    bulletItem('venue-register'),
    heading(2, '8. 设置管理员'),
    orderedItem('在 admin_users 集合中添加一条记录'),
    orderedItem('字段：openid，值填你在新环境中的 openid'),
    orderedItem('获取 openid：登录小程序后在 users 集合中找到你的记录的 _openid 字段'),
    divider(),
  ]);

  // 四、内测阶段
  await addBlocks([
    heading(1, '四、内测阶段（推荐先做）'),
    heading(2, '9. 上传体验版'),
    orderedItem('微信开发者工具 → 上传 → 填写版本号 1.0.0，备注「内测版」'),
    orderedItem('企业小程序后台 → 管理 → 版本管理 → 将刚上传的版本设为「体验版」'),
    heading(2, '10. 添加体验成员'),
    orderedItem('企业小程序后台 → 管理 → 成员管理 → 添加体验成员'),
    orderedItem('输入朋友和场馆方负责人的微信号'),
    orderedItem('他们扫体验版二维码即可使用'),
    paragraph('体验版优势：不需要审核，可以随时更新，适合小范围测试。', true),
    heading(2, '11. 内测验证清单'),
    todoItem('注册 / 登录流程正常'),
    todoItem('编辑个人资料（头像、背景、昵称）'),
    todoItem('发布约球（选场馆、选时段、发布成功）'),
    todoItem('其他用户加入约球'),
    todoItem('场馆列表 / 场馆详情展示正常'),
    todoItem('场馆入驻申请 → 管理后台审核通过'),
    todoItem('帖子发布 / 浏览 / 收藏'),
    todoItem('管理后台：审核场馆、佣金设置'),
    todoItem('各页面跳转无报错'),
    divider(),
  ]);

  // 五、正式发布
  await addBlocks([
    heading(1, '五、正式发布'),
    heading(2, '12. 提交审核'),
    orderedItem('内测验证通过后'),
    orderedItem('企业小程序后台 → 管理 → 版本管理 → 提交审核'),
    orderedItem('填写版本说明，如「约球平台，支持找球友、订场地」'),
    orderedItem('等待审核（通常 1-3 个工作日）'),
    heading(2, '13. 全量发布'),
    orderedItem('审核通过后 → 点击「发布」'),
    orderedItem('选择「全量发布」'),
    orderedItem('发布完成，所有用户可搜索和使用'),
    divider(),
  ]);

  // 六、微信支付接入
  await addBlocks([
    heading(1, '六、后续 — 微信支付接入'),
    paragraph('如需开通线上支付功能，还需额外步骤：'),
    orderedItem('注册微信支付商户号（pay.weixin.qq.com），需企业资质'),
    orderedItem('商户号审核通过后，在云开发控制台绑定商户号'),
    orderedItem('获取子商户号（sub_mch_id），填入云函数代码'),
    orderedItem('部署支付相关云函数'),
    paragraph('建议先用免费模式（线下AA）上线，支付功能后续开通后再启用。', true),
    divider(),
  ]);

  // 七、时间线
  await addBlocks([
    heading(1, '七、时间线建议'),
    bulletItem('第 1-3 天：注册企业小程序 → 拿到企业 AppID'),
    bulletItem('第 4 天：迁移项目 + 部署 → 体验版可用'),
    bulletItem('第 5-14 天：内测（朋友 + 场馆）→ 验证核心流程'),
    bulletItem('第 15 天：提交审核'),
    bulletItem('第 16-18 天：正式上线 → 全量发布'),
  ]);

  const url = `https://www.feishu.cn/docx/${docId}`;
  console.log('\n========================================');
  console.log('文档创建成功！');
  console.log('链接：', url);
  console.log('========================================');
}

main().catch(err => {
  console.error('失败:', err.message);
  process.exit(1);
});
