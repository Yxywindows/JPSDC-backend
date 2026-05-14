import { pool } from '../db/pool.js';

const topics = [
  {
    name: '生态环境',
    slug: 'ecology',
    description: '涵盖陆地生态系统、环境污染、遥感监测、植被与土地覆盖等方向的科学数据，支撑生态保护与环境治理研究。',
    keywords: ['生态', '环境监测', '遥感', '植被', '湿地'],
    match_keywords: [
      '生态', '生态系统', '环境', '环境监测', '环境质量',
      '遥感', '遥感影像', '植被', '植被覆盖', '湿地',
      '土地利用', '土地覆盖', '污染', '大气', '碳排放',
      '生物量', '净初级生产力', 'NPP', '绿地',
    ],
    sort_order: 1,
    color: '#21887b',
  },
  {
    name: '水资源与水文',
    slug: 'water',
    description: '整合河湖水质、水文过程、水资源量与洪涝灾害等多类型数据，服务流域综合管理与水安全研究。',
    keywords: ['水质', '水文', '水资源', '降水', '径流'],
    match_keywords: [
      '水质', '水文', '水资源', '水量', '降水', '降雨',
      '径流', '流量', '洪水', '洪涝', '湖泊', '水库',
      '地下水', '蒸散发', '断面', '水位', '泥沙',
    ],
    sort_order: 2,
    color: '#1e7aad',
  },
  {
    name: '农业与粮食安全',
    slug: 'agriculture',
    description: '汇聚农业气象、土壤特性、作物种植与产量遥感等数据，支持精准农业与粮食安全政策研究。',
    keywords: ['农业', '土壤', '作物', '气象', '灌溉'],
    match_keywords: [
      '农业', '农田', '作物', '粮食', '水稻', '小麦', '玉米',
      '土壤', '土壤质量', '土壤养分', '耕地', '种植',
      '气象', '气温', '气候', '灌溉', '施肥', '产量',
    ],
    sort_order: 3,
    color: '#5b8c00',
  },
  {
    name: '海洋科学',
    slug: 'marine',
    description: '提供近海环境、海洋水文、海岸带资源与海洋生态等数据，助力海洋科学研究与蓝色经济发展。',
    keywords: ['海洋', '海岸', '潮汐', '盐度', '海流'],
    match_keywords: [
      '海洋', '海岸', '海岸带', '近海', '海湾', '潮汐',
      '盐度', '海流', '海浪', '海温', '叶绿素', '浮游',
      '渔业', '珊瑚', '底栖', '海洋生态',
    ],
    sort_order: 4,
    color: '#096dd9',
  },
  {
    name: '城市与空间信息',
    slug: 'urban',
    description: '集成城市遥感、地理空间、基础设施与社会经济数据，支撑城市治理、空间规划与智慧城市建设。',
    keywords: ['城市', '空间', 'GIS', '土地利用', '交通'],
    match_keywords: [
      '城市', '城镇', '城区', '空间', '地理', 'GIS',
      '土地利用', '建筑', '道路', '交通', '人口',
      '空间规划', '遥感', '城市扩张', '热岛', '不透水面',
    ],
    sort_order: 5,
    color: '#531dab',
  },
  {
    name: '生命科学与生物多样性',
    slug: 'biodiversity',
    description: '汇集物种分布、生物多样性调查、基因资源与生态系统服务等数据，服务生物保护与生命科学研究。',
    keywords: ['物种', '生物多样性', '调查', '植物', '动物'],
    match_keywords: [
      '物种', '生物多样性', '生物', '调查', '植物', '动物',
      '鸟类', '昆虫', '鱼类', '微生物', '基因', '基因组',
      '生态系统服务', '保护区', '标本',
    ],
    sort_order: 6,
    color: '#d46b08',
  },
];

async function main() {
  for (const t of topics) {
    await pool.query(
      `INSERT INTO topic_categories
         (name, slug, description, keywords, match_keywords, sort_order, color)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (slug) DO NOTHING`,
      [t.name, t.slug, t.description, t.keywords, t.match_keywords, t.sort_order, t.color],
    );
  }
  console.log(`seeded ${topics.length} topic categories`);
}

main()
  .catch((err) => { console.error(err); process.exitCode = 1; })
  .finally(() => pool.end());
