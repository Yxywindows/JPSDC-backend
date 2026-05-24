/**
 * seedAccessSystem.js
 *
 * 初始化数据访问申请系统的种子数据：
 *   - 6 个演示用户（主管理员 / 普通用户 / 分中心管理员）
 *   - 7 个分中心（对应 kxsj_centers 全部 7 个）
 *   - 资源→分中心映射示例（geo 类型）
 *   - 8 条申请记录（覆盖全部状态枚举）
 *   - 对应的审批记录、分发记录、通知
 *
 * 密码哈希算法：pbkdf2:sha512:10000:<salt_hex>:<hash_hex>
 * 同一套算法需在 auth 路由中复用（见本文件底部 verifyPassword 函数）
 *
 * 运行：node src/scripts/seedAccessSystem.js
 * 或：  npm run db:seed-access
 *
 * 幂等：ON CONFLICT DO NOTHING，重复运行安全。
 */

import crypto from 'node:crypto';
import { pool } from '../db/pool.js';

const GEO_SPATIAL_API_ENDPOINT = process.env.GEO_SPATIAL_API_ENDPOINT || 'http://geo-spatial-backend:3002';

// ─── 密码工具函数（auth 路由也应使用相同实现） ────────────────

export function hashPassword(password) {
  const salt = crypto.randomBytes(32).toString('hex');
  const hash = crypto.pbkdf2Sync(password, salt, 10000, 64, 'sha512').toString('hex');
  return `pbkdf2:sha512:10000:${salt}:${hash}`;
}

export function verifyPassword(password, stored) {
  const parts = stored.split(':');
  if (parts.length !== 5 || parts[0] !== 'pbkdf2') return false;
  const [, , iterStr, salt, expected] = parts;
  const computed = crypto.pbkdf2Sync(password, salt, Number(iterStr), 64, 'sha512').toString('hex');
  return crypto.timingSafeEqual(Buffer.from(computed, 'hex'), Buffer.from(expected, 'hex'));
}

// ─── 种子用户 ────────────────────────────────────────────────

const USERS = [
  {
    id: 'u-admin-001',
    username: 'admin',
    nickname: '平台管理员',
    email: 'admin@jsdc.cn',
    phone: '13800000001',
    password: 'admin123',
    role: 'admin',
    status: 'active',
    realname_status: 'verified',
    realname: '系统管理员',
    subcenter_id: null,
  },
  {
    id: 'u-user-001',
    username: 'testuser',
    nickname: '测试用户张三',
    email: 'zhangsan@test.cn',
    phone: '13800000002',
    password: 'test123',
    role: 'user',
    status: 'active',
    realname_status: 'verified',
    realname: '张三',
    subcenter_id: null,
  },
  {
    id: 'u-user-002',
    username: 'researcher1',
    nickname: '研究员李伟',
    email: 'liwei@nnu.edu.cn',
    phone: '13800000003',
    password: 'research123',
    role: 'user',
    status: 'active',
    realname_status: 'verified',
    realname: '李伟',
    subcenter_id: null,
  },
  {
    id: 'u-user-003',
    username: 'student1',
    nickname: '学生王小明',
    email: 'wxm@student.cn',
    phone: '13800000004',
    password: 'student123',
    role: 'user',
    status: 'active',
    realname_status: 'unverified',
    realname: null,
    subcenter_id: null,
  },
  {
    id: 'u-sc-001',
    username: 'sc_admin',
    nickname: '长三角数据中心管理员',
    email: 'sc@jsdc.cn',
    phone: '13800000005',
    password: 'sc123',
    role: 'subcenter_admin',
    status: 'active',
    realname_status: 'verified',
    realname: '陈刚',
    subcenter_id: 'geo-spatial',
  },
  {
    id: 'u-sc-002',
    username: 'sc_water',
    nickname: '水域生态分中心管理员',
    email: 'sc_water@jsdc.cn',
    phone: '13800000006',
    password: 'scwater123',
    role: 'subcenter_admin',
    status: 'active',
    realname_status: 'verified',
    realname: '王海',
    subcenter_id: 'water-ecology',
  },
];

// ─── 种子分中心 ──────────────────────────────────────────────

const SUBCENTERS = [
  {
    id: 'geo-spatial',
    name: '地理空间智能与人地系统分中心',
    short_name: '地理空间分中心',
    kxsj_code: 6,
    description: '面向地理空间数据的采集、管理与共享服务，依托南京师范大学建设。',
    is_active: true,
    has_own_system: true,
    api_endpoint: GEO_SPATIAL_API_ENDPOINT,
    api_key: 'geo-spatial-internal-key-2026',
    contact_email: 'geo@jsdc.cn',
    sort_order: 0,
  },
  {
    id: 'water-ecology',
    name: '水域生态分中心',
    short_name: '水域生态分中心',
    kxsj_code: 5,
    description: '汇聚江苏省水域生态环境监测与研究数据。',
    is_active: true,
    has_own_system: false,
    api_endpoint: null,
    api_key: null,
    contact_email: 'water@jsdc.cn',
    sort_order: 1,
  },
  {
    id: 'pharma',
    name: '智能药学分中心',
    short_name: '智能药学分中心',
    kxsj_code: 2,
    description: '聚焦药物研发、临床试验及药物数据库建设。',
    is_active: true,
    has_own_system: false,
    api_endpoint: null,
    api_key: null,
    contact_email: 'pharma@jsdc.cn',
    sort_order: 2,
  },
  {
    id: 'brain-computer',
    name: '脑机接口分中心',
    short_name: '脑机接口分中心',
    kxsj_code: 0,
    description: '整合脑机接口领域的神经信号与实验数据集。',
    is_active: true,
    has_own_system: false,
    api_endpoint: null,
    api_key: null,
    contact_email: 'bci@jsdc.cn',
    sort_order: 3,
  },
  {
    id: 'industrial-ai',
    name: '工业人工智能分中心',
    short_name: '工业 AI 分中心',
    kxsj_code: 1,
    description: '工业互联网与智能制造领域数据服务平台。',
    is_active: true,
    has_own_system: false,
    api_endpoint: null,
    api_key: null,
    contact_email: 'iai@jsdc.cn',
    sort_order: 4,
  },
  {
    id: 'agri-bio',
    name: '农业种质资源与生物育种分中心',
    short_name: '农业育种分中心',
    kxsj_code: 3,
    description: '承载省内农业种质资源库及基因组学数据。',
    is_active: true,
    has_own_system: false,
    api_endpoint: null,
    api_key: null,
    contact_email: 'agri@jsdc.cn',
    sort_order: 5,
  },
  {
    id: 'steel',
    name: '特钢材料分中心',
    short_name: '特钢材料分中心',
    kxsj_code: 4,
    description: '高性能特种钢材料的材料科学数据中心。',
    is_active: true,
    has_own_system: false,
    api_endpoint: null,
    api_key: null,
    contact_email: 'steel@jsdc.cn',
    sort_order: 6,
  },
];

// ─── geo-spatial 资源→分中心 显式映射示例 ─────────────────────
// 这些 source_id 来自 geo-spatial-center/backend/db/init/002_seed.sql
// KXSJ 资源通过 center_code 自动推导，无需在此表中重复配置
// NNU datasets 需手动配置（示例见下方 dataset 类型注释）

const GEO_RESOURCE_MAPPINGS = [
  {
    resource_type: 'geo',
    resource_id: '5689a08e6b884e759fe354021d0e8575',  // 全球陆地水文地貌属性数据集
    subcenter_id: 'geo-spatial',
    notes: '地理空间分中心代表性数据集，演示用',
  },
  {
    resource_type: 'geo',
    resource_id: '479a1e9de36a4cb0bd47923f0035f46b',  // 西昆仑造山带碎屑锆石 U-Pb
    subcenter_id: 'geo-spatial',
    notes: null,
  },
  {
    resource_type: 'geo',
    resource_id: 'c88b03700109474183cbeec8d472a2d5',  // 中国天山康古尔—黄山剪切带
    subcenter_id: 'geo-spatial',
    notes: null,
  },
  {
    resource_type: 'geo',
    resource_id: '1cf380c41de84cee81a73108eaabdfe6',  // 玄武岩 Mg-Fe 同位素
    subcenter_id: 'geo-spatial',
    notes: null,
  },
  {
    resource_type: 'geo',
    resource_id: 'a1fb6a55ea794739b66c51482ceb635a',  // 古新世-始新世碳酸盐岩锂同位素
    subcenter_id: 'geo-spatial',
    notes: null,
  },
  {
    resource_type: 'geo',
    resource_id: 'f6141004015747c58bc9f04c9cac3fe5',  // 全新世岛屿碳酸盐铀同位素
    subcenter_id: 'geo-spatial',
    notes: null,
  },
  {
    resource_type: 'geo',
    resource_id: 'a04e30a9a735491aaa6a25aabb5df71d',  // 成冰纪斯图特冰期铊同位素
    subcenter_id: 'geo-spatial',
    notes: null,
  },
  {
    resource_type: 'geo',
    resource_id: 'b8762b26c64e4847bf3cc8678dfd7163',  // 安特勒前陆盆地钡同位素
    subcenter_id: 'geo-spatial',
    notes: null,
  },
  // ── NNU dataset 映射示例（需要先 import NNU 数据后才会生效）──
  // {
  //   resource_type: 'dataset',
  //   resource_id: '<datasets.guid 的字符串形式>',
  //   subcenter_id: 'geo-spatial',
  //   notes: 'NNU 地理空间数据集',
  // },
];

// ─── 申请记录定义（覆盖所有 status 枚举值） ─────────────────────
// 格式：{ requestNo, user_id, resource_id, resource_type, resource_name,
//          resource_detail, subcenter_id, purpose, use_scenario,
//          expected_duration, applicant_name, applicant_org,
//          applicant_email, applicant_phone, applicant_ip,
//          status, main_review_note, subcenter_review_note, rejection_reason,
//          download_token, download_url, token_expires_at, download_count,
//          max_downloads, allowed_ips, created_at, updated_at }

const now = new Date();
const d = (offsetDays, h = 9, m = 0) => {
  const t = new Date(now);
  t.setDate(t.getDate() + offsetDays);
  t.setHours(h, m, 0, 0);
  return t.toISOString();
};

const REQUEST_DEFS = [
  // 1. submitted - 已提交，待主中心审核
  {
    requestNo: 'REQ-20260501-000001',
    user_id: 'u-user-001',
    resource_id: '5689a08e6b884e759fe354021d0e8575',
    resource_type: 'geo',
    resource_name: '全球陆地水文地貌属性数据集',
    resource_detail: '全球 75.17 亿网格水文地貌属性，CC BY-ND 4.0，南京信息工程大学',
    subcenter_id: 'geo-spatial',
    purpose: '用于开展全球流域形态分析，支撑博士学位论文研究。',
    use_scenario: 'research',
    expected_duration: '6 个月',
    applicant_name: '张三',
    applicant_org: '南京大学地理与海洋科学学院',
    applicant_email: 'zhangsan@test.cn',
    applicant_phone: '13800000002',
    applicant_ip: '192.168.1.101',
    status: 'submitted',
    main_review_note: null,
    subcenter_review_note: null,
    rejection_reason: null,
    download_token: null,
    download_url: null,
    token_expires_at: null,
    download_count: 0,
    max_downloads: 3,
    allowed_ips: null,
    created_at: d(-20),
    updated_at: d(-20),
  },

  // 2. main_rejected - 主中心已拒绝
  {
    requestNo: 'REQ-20260505-000002',
    user_id: 'u-user-002',
    resource_id: '479a1e9de36a4cb0bd47923f0035f46b',
    resource_type: 'geo',
    resource_name: '西昆仑造山带沉积物中碎屑锆石 U-Pb 同位素数据集',
    resource_detail: 'CC BY-NC-ND 4.0，限条件开放，联系通讯作者',
    subcenter_id: 'geo-spatial',
    purpose: '商业地质勘探报告编制。',
    use_scenario: 'commercial',
    expected_duration: '1 个月',
    applicant_name: '李伟',
    applicant_org: '某地质勘探公司',
    applicant_email: 'liwei@nnu.edu.cn',
    applicant_phone: '13800000003',
    applicant_ip: '10.0.0.50',
    status: 'main_rejected',
    main_review_note: '该数据集为 CC BY-NC-ND 许可，商业用途不符合许可协议，予以拒绝。',
    subcenter_review_note: null,
    rejection_reason: '该数据集为 CC BY-NC-ND 许可，商业用途不符合许可协议，予以拒绝。',
    download_token: null,
    download_url: null,
    token_expires_at: null,
    download_count: 0,
    max_downloads: 3,
    allowed_ips: null,
    created_at: d(-16),
    updated_at: d(-15),
  },

  // 3. pending_subcenter - 已分发，待分中心审核
  {
    requestNo: 'REQ-20260510-000003',
    user_id: 'u-user-001',
    resource_id: 'c88b03700109474183cbeec8d472a2d5',
    resource_type: 'geo',
    resource_name: '中国天山康古尔—黄山剪切带构造演化数据集',
    resource_detail: '锆石 U-Pb、磷灰石 AFT/AHe 年代学数据，CC BY-NC-ND 4.0',
    subcenter_id: 'geo-spatial',
    purpose: '学术研究，分析天山造山带成矿系统演化历史。',
    use_scenario: 'research',
    expected_duration: '12 个月',
    applicant_name: '张三',
    applicant_org: '南京大学地球科学与工程学院',
    applicant_email: 'zhangsan@test.cn',
    applicant_phone: '13800000002',
    applicant_ip: '192.168.1.101',
    status: 'pending_subcenter',
    main_review_note: '申请目的合理，符合数据共享协议，通过主中心审核，分发至地理空间分中心。',
    subcenter_review_note: null,
    rejection_reason: null,
    download_token: null,
    download_url: null,
    token_expires_at: null,
    download_count: 0,
    max_downloads: 3,
    allowed_ips: null,
    created_at: d(-11),
    updated_at: d(-10),
  },

  // 4. subcenter_approved - 分中心已批准，可下载
  {
    requestNo: 'REQ-20260515-000004',
    user_id: 'u-user-002',
    resource_id: '1cf380c41de84cee81a73108eaabdfe6',
    resource_type: 'geo',
    resource_name: '熔体-橄榄岩相互作用引发的玄武岩Mg-Fe同位素数据集',
    resource_detail: '南京玄武岩及橄榄岩包体 Mg-Fe 同位素，CC BY-NC-ND 4.0',
    subcenter_id: 'geo-spatial',
    purpose: '地球化学研究，探讨镁铁同位素动力学分馏机制。',
    use_scenario: 'research',
    expected_duration: '3 个月',
    applicant_name: '李伟',
    applicant_org: '南京师范大学地理科学学院',
    applicant_email: 'liwei@nnu.edu.cn',
    applicant_phone: '13800000003',
    applicant_ip: '202.119.32.10',
    status: 'subcenter_approved',
    main_review_note: '学术申请，合规，通过。',
    subcenter_review_note: '已核实申请人机构资质，同意下载，有效期 30 天，最多下载 3 次。',
    rejection_reason: null,
    download_token: 'tok-geo-2026-abc123def456',
    download_url: 'http://localhost:3002/api/download/tok-geo-2026-abc123def456',
    token_expires_at: d(10),  // 10天后过期
    download_count: 0,
    max_downloads: 3,
    allowed_ips: ['202.119.32.10'],
    created_at: d(-6),
    updated_at: d(-3),
  },

  // 5. subcenter_rejected - 分中心已拒绝
  {
    requestNo: 'REQ-20260518-000005',
    user_id: 'u-user-003',
    resource_id: 'a1fb6a55ea794739b66c51482ceb635a',
    resource_type: 'geo',
    resource_name: '古新世-始新世海相浅水碳酸盐岩锂同位素数据集',
    resource_detail: '海相碳酸盐岩 δ7Li 数据，CC BY-NC-ND 4.0，限条件开放',
    subcenter_id: 'geo-spatial',
    purpose: '课堂教学案例使用。',
    use_scenario: 'education',
    expected_duration: '1 学期',
    applicant_name: '王小明',
    applicant_org: '某高校在读学生',
    applicant_email: 'wxm@student.cn',
    applicant_phone: '13800000004',
    applicant_ip: '172.16.0.5',
    status: 'subcenter_rejected',
    main_review_note: '教学目的合理，通过主中心审核。',
    subcenter_review_note: null,
    rejection_reason: '申请人未提供所在院系导师证明，无法核实教学用途，本次拒绝，请补充证明后重新申请。',
    download_token: null,
    download_url: null,
    token_expires_at: null,
    download_count: 0,
    max_downloads: 3,
    allowed_ips: null,
    created_at: d(-3),
    updated_at: d(-1),
  },

  // 6. downloaded - 已完成下载
  {
    requestNo: 'REQ-20260520-000006',
    user_id: 'u-user-001',
    resource_id: 'f6141004015747c58bc9f04c9cac3fe5',
    resource_type: 'geo',
    resource_name: '全新世岛屿碳酸盐铀同位素数据集',
    resource_detail: '南海碳酸盐岩 δ238U，CC BY-NC-ND 4.0，条件开放',
    subcenter_id: 'geo-spatial',
    purpose: '地球化学方向研究生论文数据支撑。',
    use_scenario: 'research',
    expected_duration: '6 个月',
    applicant_name: '张三',
    applicant_org: '南京大学地球科学与工程学院',
    applicant_email: 'zhangsan@test.cn',
    applicant_phone: '13800000002',
    applicant_ip: '192.168.1.101',
    status: 'downloaded',
    main_review_note: '审核通过。',
    subcenter_review_note: '同意，有效期 30 天。',
    rejection_reason: null,
    download_token: 'tok-geo-2026-finished789',
    download_url: 'http://localhost:3002/api/download/tok-geo-2026-finished789',
    token_expires_at: d(25),
    download_count: 1,
    max_downloads: 3,
    allowed_ips: ['192.168.1.101'],
    created_at: d(-8),
    updated_at: d(-2),
  },

  // 7. expired - 下载链接已过期
  {
    requestNo: 'REQ-20260520-000007',
    user_id: 'u-user-002',
    resource_id: 'a04e30a9a735491aaa6a25aabb5df71d',
    resource_type: 'geo',
    resource_name: '成冰纪斯图特冰期与马里诺冰期铊同位素数据集',
    resource_detail: '南华盆地 ε²⁰⁵Tl 数据，CC BY-NC-ND 4.0，条件开放',
    subcenter_id: 'geo-spatial',
    purpose: '古海洋化学重建研究。',
    use_scenario: 'research',
    expected_duration: '3 个月',
    applicant_name: '李伟',
    applicant_org: '南京大学地球科学与工程学院',
    applicant_email: 'liwei@nnu.edu.cn',
    applicant_phone: '13800000003',
    applicant_ip: '202.119.32.10',
    status: 'expired',
    main_review_note: '审核通过。',
    subcenter_review_note: '同意，有效期 30 天。',
    rejection_reason: null,
    download_token: 'tok-geo-2026-expired-old',
    download_url: 'http://localhost:3002/api/download/tok-geo-2026-expired-old',
    token_expires_at: d(-5),   // 5天前已过期
    download_count: 0,
    max_downloads: 3,
    allowed_ips: ['202.119.32.10'],
    created_at: d(-40),
    updated_at: d(-5),
  },

  // 8. cancelled - 用户已撤销
  {
    requestNo: 'REQ-20260521-000008',
    user_id: 'u-user-002',
    resource_id: 'b8762b26c64e4847bf3cc8678dfd7163',
    resource_type: 'geo',
    resource_name: '安特勒前陆盆地图尔奈阶钡同位素数据集',
    resource_detail: 'δ138Ba 数据，CC BY-NC-ND 4.0，条件开放',
    subcenter_id: 'geo-spatial',
    purpose: '石灰岩台地古生产力研究。',
    use_scenario: 'research',
    expected_duration: '2 个月',
    applicant_name: '李伟',
    applicant_org: '南京师范大学地理科学学院',
    applicant_email: 'liwei@nnu.edu.cn',
    applicant_phone: '13800000003',
    applicant_ip: '202.119.32.10',
    status: 'cancelled',
    main_review_note: null,
    subcenter_review_note: null,
    rejection_reason: null,
    download_token: null,
    download_url: null,
    token_expires_at: null,
    download_count: 0,
    max_downloads: 3,
    allowed_ips: null,
    created_at: d(-2),
    updated_at: d(-1),
  },
];

// ─── 主函数 ───────────────────────────────────────────────────

async function seed() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // ── 1. 用户 ──────────────────────────────────────────────
    console.log('inserting users...');
    for (const u of USERS) {
      const hash = hashPassword(u.password);
      await client.query(
        `INSERT INTO users
           (id, username, nickname, email, phone, password_hash,
            role, status, realname_status, realname, subcenter_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
         ON CONFLICT (id) DO NOTHING`,
        [u.id, u.username, u.nickname, u.email, u.phone, hash,
         u.role, u.status, u.realname_status, u.realname, u.subcenter_id],
      );
    }
    console.log(`  inserted ${USERS.length} users`);

    // ── 2. 分中心 ─────────────────────────────────────────────
    console.log('inserting subcenters...');
    for (const sc of SUBCENTERS) {
      await client.query(
        `INSERT INTO subcenters
           (id, name, short_name, kxsj_code, description,
            is_active, has_own_system, api_endpoint, api_key,
            contact_email, sort_order)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
         ON CONFLICT (id) DO UPDATE SET
           name = EXCLUDED.name,
           kxsj_code = EXCLUDED.kxsj_code,
           has_own_system = EXCLUDED.has_own_system,
           api_endpoint = EXCLUDED.api_endpoint,
           api_key = EXCLUDED.api_key,
           sort_order = EXCLUDED.sort_order`,
        [sc.id, sc.name, sc.short_name, sc.kxsj_code, sc.description,
         sc.is_active, sc.has_own_system, sc.api_endpoint, sc.api_key,
         sc.contact_email, sc.sort_order],
      );
    }
    console.log(`  inserted ${SUBCENTERS.length} subcenters`);

    // ── 3. 资源→分中心映射 ────────────────────────────────────
    console.log('inserting resource_subcenter_map...');
    for (const m of GEO_RESOURCE_MAPPINGS) {
      await client.query(
        `INSERT INTO resource_subcenter_map
           (resource_type, resource_id, subcenter_id, notes)
         VALUES ($1,$2,$3,$4)
         ON CONFLICT (resource_type, resource_id) DO NOTHING`,
        [m.resource_type, m.resource_id, m.subcenter_id, m.notes],
      );
    }
    console.log(`  inserted ${GEO_RESOURCE_MAPPINGS.length} resource mappings`);

    // ── 4. 申请记录 ───────────────────────────────────────────
    console.log('inserting access_requests...');
    const requestIds = {};   // requestNo → id
    for (const r of REQUEST_DEFS) {
      const { rows } = await client.query(
        `INSERT INTO access_requests (
           request_no, user_id,
           applicant_name, applicant_org, applicant_email, applicant_phone, applicant_ip,
           resource_id, resource_type, resource_name, resource_detail, subcenter_id,
           purpose, use_scenario, expected_duration,
           status,
           main_reviewer_id, main_reviewed_at, main_review_note,
           subcenter_reviewer, subcenter_reviewed_at, subcenter_review_note,
           rejection_reason,
           download_token, download_url, download_token_expires_at,
           download_count, max_downloads, allowed_ips,
           created_at, updated_at
         ) VALUES (
           $1,$2,$3,$4,$5,$6,$7::inet,
           $8,$9,$10,$11,$12,
           $13,$14,$15,
           $16,
           $17,$18,$19,
           $20,$21,$22,
           $23,
           $24,$25,$26,
           $27,$28,$29,
           $30,$31
         )
         ON CONFLICT (request_no) DO NOTHING
         RETURNING id, request_no`,
        [
          r.requestNo, r.user_id,
          r.applicant_name, r.applicant_org, r.applicant_email,
          r.applicant_phone, r.applicant_ip,
          r.resource_id, r.resource_type, r.resource_name,
          r.resource_detail, r.subcenter_id,
          r.purpose, r.use_scenario, r.expected_duration,
          r.status,
          r.status !== 'submitted' && r.status !== 'cancelled' ? 'u-admin-001' : null,
          r.status !== 'submitted' && r.status !== 'cancelled' ? r.updated_at : null,
          r.main_review_note,
          r.subcenter_review_note !== null || r.status === 'subcenter_approved' || r.status === 'subcenter_rejected' ? '陈刚' : null,
          r.subcenter_review_note !== null || r.status === 'subcenter_approved' || r.status === 'subcenter_rejected' ? r.updated_at : null,
          r.subcenter_review_note,
          r.rejection_reason,
          r.download_token, r.download_url, r.token_expires_at,
          r.download_count, r.max_downloads,
          r.allowed_ips ? r.allowed_ips : null,
          r.created_at, r.updated_at,
        ],
      );
      if (rows.length > 0) {
        requestIds[rows[0].request_no] = rows[0].id;
        console.log(`  [${rows[0].id}] ${rows[0].request_no}`);
      } else {
        // 已存在，查一下 ID
        const ex = await client.query(
          'SELECT id FROM access_requests WHERE request_no=$1', [r.requestNo],
        );
        if (ex.rows.length > 0) requestIds[r.requestNo] = ex.rows[0].id;
      }
    }

    // ── 5. 审批记录 ───────────────────────────────────────────
    console.log('inserting approval_records...');
    const approvalDefs = buildApprovalRecords(requestIds);
    for (const a of approvalDefs) {
      await client.query(
        `INSERT INTO approval_records
           (request_id, actor_id, actor_role, actor_name, action, note, acted_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [a.request_id, a.actor_id, a.actor_role, a.actor_name, a.action, a.note, a.acted_at],
      );
    }
    console.log(`  inserted ${approvalDefs.length} approval records`);

    // ── 6. 分发记录 ───────────────────────────────────────────
    console.log('inserting dispatch_records...');
    const dispatchDefs = buildDispatchRecords(requestIds);
    for (const dr of dispatchDefs) {
      await client.query(
        `INSERT INTO dispatch_records
           (request_id, resource_id, subcenter_id, dispatch_source,
            status, attempts, dispatched_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [dr.request_id, dr.resource_id, dr.subcenter_id,
         dr.dispatch_source, dr.status, dr.attempts, dr.dispatched_at],
      );
    }
    console.log(`  inserted ${dispatchDefs.length} dispatch records`);

    // ── 7. 通知 ───────────────────────────────────────────────
    console.log('inserting notifications...');
    const notifDefs = buildNotifications(requestIds);
    for (const n of notifDefs) {
      await client.query(
        `INSERT INTO notifications
           (user_id, type, title, body, request_id, is_read, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [n.user_id, n.type, n.title, n.body, n.request_id, n.is_read, n.created_at],
      );
    }
    console.log(`  inserted ${notifDefs.length} notifications`);

    // ── 8. 操作日志 ───────────────────────────────────────────
    console.log('inserting operation_logs...');
    await client.query(
      `INSERT INTO operation_logs
         (actor_id, actor_role, actor_name, module, action,
          target_type, target_id, detail, ip, created_at)
       VALUES
         ('u-admin-001','admin','平台管理员','system','seed_data',
          'seed','access_system',
          '{"note":"由 seedAccessSystem.js 初始化"}'::jsonb,
          NULL, now())`,
    );
    console.log('  inserted system seed log');

    await client.query('COMMIT');
    console.log('\n✓ seed completed successfully');
    printSummary();
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// ─── 审批记录构建 ─────────────────────────────────────────────

function buildApprovalRecords(ids) {
  const records = [];
  const defs = REQUEST_DEFS;

  for (const r of defs) {
    const rid = ids[r.requestNo];
    if (!rid) continue;

    // submit 动作（所有申请都有）
    records.push({
      request_id: rid,
      actor_id: r.user_id,
      actor_role: 'user',
      actor_name: r.applicant_name,
      action: 'submit',
      note: null,
      acted_at: r.created_at,
    });

    if (r.status === 'main_rejected') {
      records.push({
        request_id: rid,
        actor_id: 'u-admin-001',
        actor_role: 'admin',
        actor_name: '平台管理员',
        action: 'main_reject',
        note: r.rejection_reason,
        acted_at: r.updated_at,
      });
    }

    if (['pending_subcenter','subcenter_approved','subcenter_rejected',
         'downloaded','expired'].includes(r.status)) {
      records.push({
        request_id: rid,
        actor_id: 'u-admin-001',
        actor_role: 'admin',
        actor_name: '平台管理员',
        action: 'main_approve',
        note: r.main_review_note,
        acted_at: new Date(new Date(r.created_at).getTime() + 24 * 60 * 60 * 1000).toISOString(),
      });
      records.push({
        request_id: rid,
        actor_id: 'system',
        actor_role: 'system',
        actor_name: '系统',
        action: 'dispatch',
        note: `已分发至分中心：${r.subcenter_id}`,
        acted_at: new Date(new Date(r.created_at).getTime() + 24 * 60 * 60 * 1000 + 30000).toISOString(),
      });
    }

    if (['subcenter_approved','downloaded','expired'].includes(r.status)) {
      records.push({
        request_id: rid,
        actor_id: 'u-sc-001',
        actor_role: 'subcenter_admin',
        actor_name: '陈刚',
        action: 'subcenter_approve',
        note: r.subcenter_review_note,
        acted_at: r.updated_at,
      });
    }

    if (r.status === 'subcenter_rejected') {
      records.push({
        request_id: rid,
        actor_id: 'u-sc-001',
        actor_role: 'subcenter_admin',
        actor_name: '陈刚',
        action: 'subcenter_reject',
        note: r.rejection_reason,
        acted_at: r.updated_at,
      });
    }

    if (r.status === 'downloaded') {
      records.push({
        request_id: rid,
        actor_id: r.user_id,
        actor_role: 'user',
        actor_name: r.applicant_name,
        action: 'download',
        note: null,
        acted_at: r.updated_at,
      });
    }

    if (r.status === 'expired') {
      records.push({
        request_id: rid,
        actor_id: 'system',
        actor_role: 'system',
        actor_name: '系统',
        action: 'expire',
        note: '下载令牌已超过有效期，系统自动标记过期。',
        acted_at: r.token_expires_at ?? r.updated_at,
      });
    }

    if (r.status === 'cancelled') {
      records.push({
        request_id: rid,
        actor_id: r.user_id,
        actor_role: 'user',
        actor_name: r.applicant_name,
        action: 'cancel',
        note: '用户主动撤销申请。',
        acted_at: r.updated_at,
      });
    }
  }

  return records;
}

// ─── 分发记录构建 ─────────────────────────────────────────────

function buildDispatchRecords(ids) {
  const records = [];

  for (const r of REQUEST_DEFS) {
    const rid = ids[r.requestNo];
    if (!rid) continue;
    if (!['pending_subcenter','subcenter_approved','subcenter_rejected',
          'downloaded','expired'].includes(r.status)) continue;

    records.push({
      request_id: rid,
      resource_id: r.resource_id,
      subcenter_id: r.subcenter_id,
      dispatch_source: 'auto',
      status: 'success',
      attempts: 1,
      dispatched_at: new Date(new Date(r.created_at).getTime() + 24 * 60 * 60 * 1000 + 30000).toISOString(),
    });
  }

  return records;
}

// ─── 通知构建 ─────────────────────────────────────────────────

function buildNotifications(ids) {
  const notifs = [];

  for (const r of REQUEST_DEFS) {
    const rid = ids[r.requestNo];
    if (!rid) continue;

    // 提交确认通知
    notifs.push({
      user_id: r.user_id,
      type: 'request_submitted',
      title: '申请已提交',
      body: `您对《${r.resource_name}》的数据访问申请（${r.requestNo}）已提交，请等待主中心审核。`,
      request_id: rid,
      is_read: r.status !== 'submitted',  // 除待审外其他都标为已读
      created_at: r.created_at,
    });

    if (r.status === 'main_rejected') {
      notifs.push({
        user_id: r.user_id,
        type: 'main_rejected',
        title: '申请未通过主中心审核',
        body: `您的申请（${r.requestNo}）已被主中心拒绝。原因：${r.rejection_reason}`,
        request_id: rid,
        is_read: false,
        created_at: r.updated_at,
      });
    }

    if (['subcenter_approved','downloaded','expired'].includes(r.status)) {
      notifs.push({
        user_id: r.user_id,
        type: 'main_approved',
        title: '主中心审核通过',
        body: `您的申请（${r.requestNo}）已通过主中心审核，已转交分中心处理，请耐心等待。`,
        request_id: rid,
        is_read: true,
        created_at: new Date(new Date(r.created_at).getTime() + 24 * 60 * 60 * 1000).toISOString(),
      });
      notifs.push({
        user_id: r.user_id,
        type: 'subcenter_approved',
        title: '分中心已批准，可下载数据',
        body: `您的申请（${r.requestNo}）已获分中心批准！下载令牌有效期至 ${new Date(r.token_expires_at).toLocaleDateString('zh-CN')}，最多可下载 ${r.max_downloads} 次，请前往"我的申请"页面下载。`,
        request_id: rid,
        is_read: r.status === 'downloaded',
        created_at: r.updated_at,
      });
    }

    if (r.status === 'subcenter_rejected') {
      notifs.push({
        user_id: r.user_id,
        type: 'subcenter_rejected',
        title: '分中心已拒绝申请',
        body: `您的申请（${r.requestNo}）已被分中心拒绝。原因：${r.rejection_reason}`,
        request_id: rid,
        is_read: false,
        created_at: r.updated_at,
      });
    }

    if (r.status === 'expired') {
      notifs.push({
        user_id: r.user_id,
        type: 'subcenter_approved',
        title: '主中心审核通过',
        body: `您的申请（${r.requestNo}）已通过主中心审核。`,
        request_id: rid,
        is_read: true,
        created_at: new Date(new Date(r.created_at).getTime() + 24 * 60 * 60 * 1000).toISOString(),
      });
    }
  }

  return notifs;
}

// ─── 完成摘要打印 ─────────────────────────────────────────────

function printSummary() {
  console.log('\n═══════════════════════════════════════════════════');
  console.log('  演示账号（密码哈希算法: pbkdf2:sha512:10000）');
  console.log('───────────────────────────────────────────────────');
  console.log('  username      password       role');
  console.log('  admin         admin123       admin（平台管理员）');
  console.log('  testuser      test123        user（已实名）');
  console.log('  researcher1   research123    user（已实名）');
  console.log('  student1      student123     user（未实名）');
  console.log('  sc_admin      sc123          subcenter_admin（地理空间）');
  console.log('  sc_water      scwater123     subcenter_admin（水域生态）');
  console.log('───────────────────────────────────────────────────');
  console.log('  已插入 7 个分中心配置（含 geo-spatial 有独立系统）');
  console.log('  已插入 8 条申请记录，覆盖全部状态枚举：');
  console.log('    submitted / main_rejected / pending_subcenter /');
  console.log('    subcenter_approved / subcenter_rejected /');
  console.log('    downloaded / expired / cancelled');
  console.log('═══════════════════════════════════════════════════\n');
}

// ─── 入口 ─────────────────────────────────────────────────────

seed()
  .catch((err) => {
    console.error('seed failed:', err);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
