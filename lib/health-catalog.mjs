import { create, date, day, fail, find, number, remove, words } from './core.mjs'

export const meals = ['早餐', '午餐', '晚餐', '加餐']
const foods = [
  ['米饭', 116], ['鲜玉米', 106], ['馒头', 221], ['燕麦片', 367], ['面包', 312], ['红薯', 99], ['小米粥', 46], ['马铃薯', 76],
  ['猪肉包子', 227], ['面条（生）', 284], ['白薯', 104], ['水煮鸡蛋', 155], ['全脂牛奶', 61, 'ml'], ['苹果', 52], ['鸡胸肉', 165], ['西兰花', 34],
].map(([name, rate, unit = 'g'], index) => ({ id: `food-${index}`, name, rate, unit, index }))
const sports = [
  ['散步', 201], ['平路快走（8 公里/小时）', 483], ['爬山', 563], ['一般健美操', 242], ['健美操（强度较大）', 403], ['篮球', 403],
  ['篮球（比赛）', 563], ['篮球（投篮）', 282], ['跑步（8 公里/小时）', 563], ['跑步（8.4 公里/小时）', 644], ['跑步（9.7 公里/小时）', 724],
].map(([name, rate], index) => ({ id: `sport-${index}`, name, rate, unit: 'min' }))
const measurements = { weight: ['体重', 'kg', 25, 400], height: ['身高', 'cm', 90, 250], circumference: ['围度', 'cm', 10, 350] }
const emptyCatalog = () => ({ foods: [], sports: [], presets: [], measurements: [] })

function image(value) {
  if (!value) return ''
  if (typeof value !== 'string' || value.length > 340000 || !/^data:image\/(?:jpeg|png|webp);base64,[a-zA-Z0-9+/]+={0,2}$/.test(value)) fail('请上传 JPEG、PNG 或 WebP 图片，最大 250 KB。')
  return value
}

export function catalogActions(health, action, data, now) {
  const catalog = health.catalog ??= emptyCatalog()
  if (action === 'catalog-item') {
    if (!['foods', 'sports', 'presets'].includes(data.kind)) fail('请选择目录。')
    const unit = data.kind === 'foods' ? data.unit : data.kind === 'sports' ? 'min' : 'portion'
    if (data.kind === 'foods' && !['g', 'ml'].includes(unit)) fail('请选择克或毫升。')
    const items = catalog[data.kind]
    const item = { name: words(data.name, '名称', 60), rate: number(data.rate, '参考热量', 0, 15000), unit, image: image(data.image) }
    return data.id ? Object.assign(find(items, data.id, '目录项目'), item) : create(items, item)
  }
  if (action === 'catalog-delete') {
    if (!['foods', 'sports', 'presets'].includes(data.kind)) fail('请选择目录。')
    return remove(catalog[data.kind], data.id)
  }
  if (action === 'measurement') {
    if (!Object.hasOwn(measurements, data.kind)) fail('请选择测量项目。')
    const [label, , min, max] = measurements[data.kind]
    const item = { kind: data.kind, part: data.kind === 'circumference' ? words(data.part, '测量部位', 24) : '', value: number(data.value, label, min, max), date: date(data.date ?? day(now)), at: now }
    return data.id ? Object.assign(find(catalog.measurements, data.id), item) : create(catalog.measurements, item)
  }
  if (action === 'measurement-delete') return remove(catalog.measurements, data.id)
  if (action === 'catalog-record') {
    const kind = data.kind
    if (!['foods', 'sports', 'presets'].includes(kind)) fail('请选择目录。')
    const item = find([...(kind === 'foods' ? foods : kind === 'sports' ? sports : []), ...catalog[kind]], data.item, '目录项目')
    if (kind !== 'sports' && !meals.includes(data.meal)) fail('请选择餐次。')
    const factor = item.unit === 'ml' && data.quantityUnit === 'l' ? 1000 : 1
    const quantity = number(data.quantity ?? 1, '份量或时长', 0.001, item.unit === 'min' ? 1440 : 10000 / factor) * factor
    const amount = Math.round(quantity * item.rate / ({ min: 60, portion: 1 }[item.unit] ?? 100))
    if (amount > 15000) fail('单条记录热量上限为 15000 千卡。')
    return create(health.entries, { type: kind === 'sports' ? 'exercise' : 'intake', name: item.name, meal: kind === 'sports' ? '' : data.meal, date: date(data.date ?? day(now)), at: now, amount, item: item.id, quantity, unit: item.unit })
  }
  return fail('无法识别健康操作。')
}

export function catalogView(health, anchor) {
  const catalog = health.catalog ?? emptyCatalog()
  const count = new Map()
  for (const entry of health.entries) if (entry.item) count.set(entry.item, (count.get(entry.item) ?? 0) + 1)
  const annotate = (items) => items.map((item) => ({ ...item, uses: count.get(item.id) ?? 0 }))
  const history = catalog.measurements.slice().reverse().sort((a, b) => b.date.localeCompare(a.date) || b.at - a.at)
  return { meals, foods: annotate([...foods, ...catalog.foods]), sports: annotate([...sports, ...catalog.sports]), presets: annotate(catalog.presets), measurements, history, weight: history.find((item) => item.kind === 'weight' && item.date <= anchor)?.value ?? health.profile?.weight ?? null, height: history.find((item) => item.kind === 'height' && item.date <= anchor)?.value ?? health.profile?.height ?? null }
}
