export type RecordType = 'expense' | 'income'
export type CategoryType = RecordType | 'transfer'

export interface LedgerRecord {
  id: number
  type: RecordType
  amount: number
  category: string
  icon: string
  color: string
  note: string
  account: string
  accountId: number
  occurredAt: string
  createdAt: number
  // 报销状态：0 普通记录，1 待报销支出，2 已报销支出/报销入账（均不计入收支统计）
  reimburseStatus: number
}

export interface Category {
  id: number
  name: string
  type: CategoryType
  icon: string
  color: string
  isDefault: boolean
  parentId: number
  sortOrder: number
}

export interface CategorySeed {
  name: string
  type: CategoryType
  icon: string
  color: string
  children: CategorySeed[]
}

export interface Account {
  id: number
  name: string
  balance: number
  icon: string
  color: string
  isDefault: boolean
  parentId: number
  isGroup: boolean
}

export interface AccountSeed {
  name: string
  icon: string
  color: string
}

export interface Transfer {
  id: number
  amount: number
  category: string
  fromAccountId: number
  fromAccount: string
  toAccountId: number
  toAccount: string
  note: string
  occurredAt: string
  createdAt: number
}

export interface MonthSummary {
  expense: number
  income: number
  count: number
}

export const DEFAULT_ACCOUNTS: AccountSeed[] = [
  { name: '现金', icon: '现', color: '#6C63FF' },
  { name: '微信', icon: '微', color: '#3FAE5A' },
  { name: '支付宝', icon: '支', color: '#3D8AE5' },
  { name: '银行卡', icon: '卡', color: '#E0568C' }
]

export const CATEGORY_COLORS = ['#6C63FF', '#FF8A65', '#4FA8DE', '#43AA8B', '#EC6E9E', '#F0A24A', '#8A93A6']

function leaf(name: string, type: CategoryType, icon: string, color: string): CategorySeed {
  return { name: name, type: type, icon: icon, color: color, children: [] }
}

function root(name: string, type: CategoryType, icon: string, color: string, children: CategorySeed[]): CategorySeed {
  return { name: name, type: type, icon: icon, color: color, children: children }
}

export const DEFAULT_CATEGORY_TREE: CategorySeed[] = [
  root('餐饮', 'expense', '餐', '#FF8A65', [
    leaf('买菜', 'expense', '菜', '#FF8A65'),
    leaf('午餐', 'expense', '午', '#FF8A65'),
    leaf('晚餐', 'expense', '晚', '#FF8A65'),
    leaf('早餐', 'expense', '早', '#FF8A65'),
    leaf('外卖', 'expense', '外', '#FF8A65'),
    leaf('饮料', 'expense', '饮', '#FF8A65'),
    leaf('零食', 'expense', '零', '#FF8A65')
  ]),
  root('交通', 'expense', '行', '#4FA8DE', [
    leaf('公交地铁', 'expense', '乘', '#4FA8DE'),
    leaf('打车', 'expense', '打', '#4FA8DE'),
    leaf('加油', 'expense', '油', '#4FA8DE'),
    leaf('停车', 'expense', '停', '#4FA8DE'),
    leaf('火车飞机', 'expense', '飞', '#4FA8DE')
  ]),
  root('购物', 'expense', '购', '#EC6E9E', [
    leaf('日用品', 'expense', '日', '#EC6E9E'),
    leaf('服饰', 'expense', '衣', '#EC6E9E'),
    leaf('数码', 'expense', '数', '#EC6E9E'),
    leaf('美妆', 'expense', '妆', '#EC6E9E'),
    leaf('家居', 'expense', '家', '#EC6E9E')
  ]),
  root('居住', 'expense', '住', '#8B72E8', [
    leaf('房租', 'expense', '租', '#8B72E8'),
    leaf('水电燃气', 'expense', '水', '#8B72E8'),
    leaf('物业', 'expense', '物', '#8B72E8'),
    leaf('宽带', 'expense', '网', '#8B72E8')
  ]),
  root('娱乐', 'expense', '娱', '#F0A24A', [
    leaf('电影', 'expense', '影', '#F0A24A'),
    leaf('游戏', 'expense', '游', '#F0A24A'),
    leaf('旅游', 'expense', '旅', '#F0A24A'),
    leaf('运动', 'expense', '动', '#F0A24A'),
    leaf('订阅', 'expense', '订', '#F0A24A')
  ]),
  root('医疗', 'expense', '医', '#EF6A75', [
    leaf('药品', 'expense', '药', '#EF6A75'),
    leaf('门诊', 'expense', '诊', '#EF6A75'),
    leaf('体检', 'expense', '检', '#EF6A75')
  ]),
  root('教育', 'expense', '学', '#63A375', [
    leaf('书籍', 'expense', '书', '#63A375'),
    leaf('课程', 'expense', '课', '#63A375'),
    leaf('学费', 'expense', '费', '#63A375')
  ]),
  root('人情', 'expense', '礼', '#D4875D', [
    leaf('请客', 'expense', '请', '#D4875D'),
    leaf('礼物', 'expense', '礼', '#D4875D'),
    leaf('份子钱', 'expense', '份', '#D4875D')
  ]),
  root('其他支出', 'expense', '其', '#8A93A6', [
    leaf('宠物', 'expense', '宠', '#8A93A6'),
    leaf('办公', 'expense', '办', '#8A93A6'),
    leaf('手续费', 'expense', '费', '#8A93A6')
  ]),
  root('工资', 'income', '薪', '#43AA8B', [
    leaf('月薪', 'income', '薪', '#43AA8B'),
    leaf('加班费', 'income', '加', '#43AA8B'),
    leaf('补贴', 'income', '补', '#43AA8B')
  ]),
  root('奖金', 'income', '奖', '#D9A62E', [
    leaf('年终奖', 'income', '终', '#D9A62E'),
    leaf('项目奖', 'income', '项', '#D9A62E')
  ]),
  root('兼职', 'income', '兼', '#6C63FF', [
    leaf('副业', 'income', '副', '#6C63FF'),
    leaf('稿费', 'income', '稿', '#6C63FF')
  ]),
  root('理财', 'income', '理', '#4D908E', [
    leaf('利息', 'income', '息', '#4D908E'),
    leaf('分红', 'income', '红', '#4D908E'),
    leaf('基金', 'income', '基', '#4D908E')
  ]),
  root('红包', 'income', '包', '#EF6A75', [
    leaf('收红包', 'income', '包', '#EF6A75'),
    leaf('礼金', 'income', '金', '#EF6A75')
  ]),
  root('其他收入', 'income', '其', '#8A93A6', [
    leaf('报销', 'income', '销', '#8A93A6'),
    leaf('退款', 'income', '退', '#8A93A6')
  ]),
  leaf('转账', 'transfer', '转', '#6C63FF'),
  leaf('理财', 'transfer', '理', '#4FA8DE'),
  leaf('赎回', 'transfer', '赎', '#43AA8B'),
  leaf('同名转账', 'transfer', '同', '#8A93A6'),
  leaf('借出', 'transfer', '借', '#F0A24A'),
  leaf('还款', 'transfer', '还', '#EC6E9E')
]

export function pad2(value: number): string {
  return value < 10 ? `0${value}` : `${value}`
}

function priorityOf(op: string): number {
  return (op == '*' || op == '/') ? 2 : 1
}

function applyTop(values: number[], ops: string[]): boolean {
  if (values.length < 2 || ops.length == 0) return false
  const b = values.pop() as number
  const a = values.pop() as number
  const op = ops.pop() as string
  let result = 0
  if (op == '+') {
    result = a + b
  } else if (op == '-') {
    result = a - b
  } else if (op == '*') {
    result = a * b
  } else if (op == '/') {
    if (b == 0) return false
    result = a / b
  }
  values.push(result)
  return true
}

// 计算金额表达式，支持 + - × ÷ 与小数
export function evaluateExpression(expression: string): number {
  const expr = expression.replace(/×/g, '*').replace(/÷/g, '/')
  const tokens: string[] = []
  let current = ''
  for (let i = 0; i < expr.length; i++) {
    const ch = expr[i]
    if (ch == '+' || ch == '-' || ch == '*' || ch == '/') {
      if (current.length > 0) {
        tokens.push(current)
        current = ''
      }
      tokens.push(ch)
    } else {
      current += ch
    }
  }
  if (current.length > 0) tokens.push(current)
  if (tokens.length == 0) return 0
  const values: number[] = []
  const ops: string[] = []
  let expectNumber = true
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]
    if (token == '+' || token == '-' || token == '*' || token == '/') {
      if (expectNumber) {
        if (token == '-') values.push(0)
        else continue
      }
      while (ops.length > 0 && priorityOf(ops[ops.length - 1]) >= priorityOf(token)) {
        if (!applyTop(values, ops)) break
      }
      ops.push(token)
      expectNumber = true
    } else {
      const num = Number(token)
      if (isNaN(num)) return 0
      values.push(num)
      expectNumber = false
    }
  }
  while (ops.length > 0) {
    if (!applyTop(values, ops)) break
  }
  if (values.length == 0) return 0
  return values[0]
}

export function currentMonth(): string {
  const now = new Date()
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}`
}

export function currentDate(): string {
  const now = new Date()
  return `${currentMonth()}-${pad2(now.getDate())}`
}

export function currentTime(): string {
  const now = new Date()
  return `${pad2(now.getHours())}:${pad2(now.getMinutes())}`
}

export function currentYear(): number {
  return new Date().getFullYear()
}

export function shiftMonth(month: string, offset: number): string {
  const parts = month.split('-')
  const date = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1 + offset, 1)
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}`
}

export function monthTitle(month: string): string {
  const parts = month.split('-')
  return `${parts[0]}年${parseInt(parts[1])}月`
}

export function formatMoney(cents: number): string {
  const sign = cents < 0 ? '-' : ''
  return `${sign}${(Math.abs(cents) / 100).toFixed(2)}`
}

export function dateLabel(value: string): string {
  const date = value.substring(0, 10)
  const parts = date.split('-')
  if (parts.length < 3) return date
  const year = parseInt(parts[0])
  const month = parseInt(parts[1])
  const day = parseInt(parts[2])
  const week = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][new Date(year, month - 1, day).getDay()]
  if (date == currentDate()) return `今天 · ${week}`
  const yesterday = new Date()
  yesterday.setDate(yesterday.getDate() - 1)
  const yesterdayText = `${yesterday.getFullYear()}-${pad2(yesterday.getMonth() + 1)}-${pad2(yesterday.getDate())}`
  if (date == yesterdayText) return `昨天 · ${week}`
  if (year == new Date().getFullYear()) return `${month}月${day}日 · ${week}`
  return `${year}年${month}月${day}日 · ${week}`
}

export function summarize(records: LedgerRecord[]): MonthSummary {
  const summary: MonthSummary = { expense: 0, income: 0, count: records.length }
  for (let i = 0; i < records.length; i++) {
    const item = records[i]
    // 待报销/已报销相关记录不计入收支统计
    if (item.reimburseStatus != 0) continue
    if (item.type == 'expense') {
      summary.expense += item.amount
    } else {
      summary.income += item.amount
    }
  }
  return summary
}
