process.env.FEISHU_APP_ID = 'cli_a957b3faa0b81cc3';
process.env.FEISHU_APP_SECRET = 'mx7YSFifAwmzF1bHCkjmAoIqzfRKup4E';

const { FeishuApiService } = await import('/Users/hanwei3/.npm/_npx/489e72da0b3a8bbf/node_modules/feishu-mcp/dist/services/feishuApiService.js');

const service = new FeishuApiService();
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function main() {
  console.log('创建文档...');
  const doc = await service.createDocument('同城拼球小程序 — 企业资质发布流程');
  const docId = doc.document.document_id;
  console.log('文档ID:', docId);

  const pageBlockId = docId;
  let idx = 0;

  async function addBlock(fn) {
    await sleep(350);
    await fn();
    idx++;
  }

  async function h1(t) { await addBlock(() => service.createHeadingBlock(docId, pageBlockId, t, 1, idx)); }
  async function h2(t) { await addBlock(() => service.createHeadingBlock(docId, pageBlockId, t, 2, idx)); }
  async function p(t) { await addBlock(() => service.createTextBlock(docId, pageBlockId, [{ text: t, bold: false }], 1, idx)); }
  async function pb(t) { await addBlock(() => service.createTextBlock(docId, pageBlockId, [{ text: t, bold: true }], 1, idx)); }
  async function bullet(t) { await addBlock(() => service.createListBlock(docId, pageBlockId, t, false, idx)); }
  async function ordered(t) { await addBlock(() => service.createListBlock(docId, pageBlockId, t, true, idx)); }

  console.log('写入内容...');

  await h1('一、注册企业主体小程序');
  await h2('1. 准备材料');
  await bullet('营业执照 — 个体工商户或公司均可，需在有效期内');
  await bullet('法人身份证 — 正反面照片');
  await bullet('银行账户 — 公司用对公账户，个体户可用法人私人银行卡');
  await bullet('企业邮箱 — 未注册过微信公众平台的邮箱');
  console.log('  [1/7] 准备材料 ✓');

  await h2('2. 注册流程');
  await ordered('打开 mp.weixin.qq.com → 点击「立即注册」→ 选择「小程序」');
  await ordered('填写邮箱、设置密码、邮箱验证');
  await ordered('主体类型选「企业」或「个体工商户」');
  await ordered('填写营业执照信息、法人信息');
  await ordered('完成对公打款验证（微信会向账户打小额款项，1-3个工作日到账，填写打款金额验证）');
  await ordered('验证通过 → 注册完成');
  await pb('预计耗时：注册 + 打款验证共 1-3 个工作日');
  console.log('  [2/7] 注册流程 ✓');

  await h1('二、小程序基本设置');
  await h2('3. 填写小程序信息');
  await p('登录企业小程序后台（mp.weixin.qq.com），进入 设置 → 基本设置：');
  await bullet('小程序名称：同城拼球（需全平台唯一）');
  await bullet('小程序图标：上传 App 图标（144×144px）');
  await bullet('小程序简介：例如「找球友、订场地、一起打球」');
  await bullet('服务类目：建议选 生活服务 > 体育 或 工具 > 信息查询');
  await pb('注意：涉及在线支付需补充电商平台或生活服务类目，部分类目需额外资质。');
  console.log('  [3/7] 基本设置 ✓');

  await h1('三、迁移项目到企业小程序');
  await h2('4. 替换 AppID');
  await ordered('企业小程序后台 → 开发管理 → 开发设置 → 复制 AppID');
  await ordered('微信开发者工具 → 详情 → 基本信息 → 修改为新的企业 AppID');

  await h2('5. 重新开通云开发');
  await ordered('微信开发者工具 → 云开发控制台 → 开通云开发');
  await ordered('创建新云环境，记下环境 ID（如 cloud1-xxxxxx）');
  await ordered('修改 src/app.ts 中 Taro.cloud.init({ env: "新环境ID" })');

  await h2('6. 重建数据库集合');
  await p('在新云环境数据库中创建以下集合：');
  await bullet('users — 仅创建者可读写 — 用户信息');
  await bullet('matches — 所有用户可读，仅创建者可写 — 约球活动');
  await bullet('venues — 所有用户可读，仅管理端可写 — 场馆信息');
  await bullet('venue_slots — 所有用户可读，仅管理端可写 — 场地时段');
  await bullet('user_actions — 仅创建者可读写 — 用户行为记录');
  await bullet('ratings — 所有用户可读，仅创建者可写 — 球友评价');
  await bullet('posts — 所有用户可读，仅创建者可写 — 帖子/动态');
  await bullet('admin_users — 仅管理端可读写 — 管理员名单');
  await bullet('admin_sessions — 仅管理端可读写 — 管理员登录会话');
  await bullet('orders — 仅管理端可读写 — 支付订单');
  await bullet('platform_config — 仅管理端可读写 — 平台配置');
  await bullet('wallet — 仅管理端可读写 — 用户钱包');
  console.log('  [4/7] 迁移项目 ✓');

  await h2('7. 部署云函数');
  await p('cloud/ 目录下每个云函数右键 → 上传并部署（云端安装依赖）：');
  await bullet('login、match、admin-auth');
  await bullet('pay-config、pay-create-order、pay-callback、pay-refund');
  await bullet('venue-register');

  await h2('8. 设置管理员');
  await ordered('在 admin_users 集合中添加记录');
  await ordered('字段 openid，值填你的 openid');
  await ordered('在 users 集合中找到你的记录的 _openid 字段即可获取');

  await h1('四、内测阶段（推荐先做）');
  await h2('9. 上传体验版');
  await ordered('微信开发者工具 → 上传 → 版本号 1.0.0');
  await ordered('小程序后台 → 版本管理 → 设为体验版');

  await h2('10. 添加体验成员');
  await ordered('小程序后台 → 成员管理 → 添加体验成员');
  await ordered('输入朋友和场馆方负责人的微信号');
  await ordered('扫体验版二维码即可使用');
  await pb('体验版不需要审核，可随时更新，适合小范围测试。');
  console.log('  [5/7] 内测阶段 ✓');

  await h2('11. 内测验证清单');
  await bullet('☐ 注册 / 登录流程正常');
  await bullet('☐ 编辑个人资料（头像、背景、昵称）');
  await bullet('☐ 发布约球（选场馆、选时段、发布成功）');
  await bullet('☐ 其他用户加入约球');
  await bullet('☐ 场馆列表 / 场馆详情展示正常');
  await bullet('☐ 场馆入驻申请 → 管理后台审核通过');
  await bullet('☐ 帖子发布 / 浏览 / 收藏');
  await bullet('☐ 管理后台：审核场馆、佣金设置');
  await bullet('☐ 各页面跳转无报错');

  await h1('五、正式发布');
  await h2('12. 提交审核');
  await ordered('内测验证通过后');
  await ordered('小程序后台 → 版本管理 → 提交审核');
  await ordered('版本说明：「约球平台，支持找球友、订场地」');
  await ordered('等待审核（通常 1-3 个工作日）');

  await h2('13. 全量发布');
  await ordered('审核通过 → 点击「发布」→ 全量发布');
  await ordered('所有用户可搜索和使用');
  console.log('  [6/7] 正式发布 ✓');

  await h1('六、后续 — 微信支付接入');
  await p('如需线上支付功能：');
  await ordered('注册微信支付商户号（pay.weixin.qq.com）');
  await ordered('云开发控制台绑定商户号');
  await ordered('获取子商户号填入云函数代码');
  await ordered('部署支付相关云函数');
  await pb('建议先用免费模式（线下AA）上线，支付功能后续启用。');

  await h1('七、时间线建议');
  await bullet('第 1-3 天：注册企业小程序 → 拿到 AppID');
  await bullet('第 4 天：迁移项目 + 部署 → 体验版可用');
  await bullet('第 5-14 天：内测 → 验证核心流程');
  await bullet('第 15 天：提交审核');
  await bullet('第 16-18 天：正式上线');
  console.log('  [7/7] 时间线 ✓');

  const url = 'https://www.feishu.cn/docx/' + docId;
  console.log('\n========================================');
  console.log('文档创建成功！');
  console.log('链接：' + url);
  console.log('========================================');
}

main().catch(err => {
  console.error('失败:', err.message || err);
  process.exit(1);
});
