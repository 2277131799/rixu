import { add, button, empty, esc, field, heading, ico, names, panel } from './ui.js'

const modules = [
  ['goals', '年度进度和子目标'], ['friends', '好友空间、聊天和申请'], ['find', '按完整邮箱发送好友申请'], ['moments', '好友动态、评论和点赞'],
  ['schedule', '按日期查看安排'], ['habits', '记录每日习惯'], ['focus', '计时和专注统计'],
  ['notes', '记录想法与备忘'], ['finance', '收支和还款提醒'], ['health', '饮食、运动与体重'],
  ['sleep', '作息与睡眠记录'], ['holidays', '倒数与节日提醒'], ['cycle', '周期记录'],
]
const peerAttr = (id) => 'data-id="' + esc(id) + '"'
const limit = (n) => 'maxlength="' + n + '"'
const checked = (value) => value ? ' checked' : ''
const submit = (label) => '<p class="form-error" role="status"></p><button type="submit" class="button primary">' + label + '</button>'
const socialForm = (action, body, label, attrs = '') => '<form class="form" data-form="social" data-command="' + action + '" ' + attrs + '>' + body + submit(label) + '</form>'
const localTime = (value) => value ? new Date(value).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''
const sharing = [['schedule','未来七天日程'],['habits','今日习惯打卡'],['focus','今日专注时长'],['goals','目标完成进度']]

export function apps() {
  return heading('应用', '') + '<div class="app-library">' + modules.map(([id, sub]) =>
    '<button type="button" class="app-tile" data-view="' + id + '"><span class="module-icon">' + ico(id) + '</span><span><strong>' + names[id] + '</strong><small>' + sub + '</small></span></button>').join('') + '</div>'
}
export function mine({ email }) {
  return heading('我的', '') + '<div class="profile-strip"><img src="mark.svg" alt=""><div><strong>' + (email ? esc(email) : '本地工作台') +
    '</strong><p>' + (email ? '工作区已连接日序账号' : '登录邮箱账号即可跨端同步') + '</p></div></div>' +
    panel('账户与偏好', '<div class="mine-links">' +
    button('账号与同步', 'workspace') + '<button class="button" type="button" data-view="settings">秘书设置</button><button class="button" type="button" data-view="friends">好友与空间展示</button><button class="button" type="button" data-view="moments">朋友圈</button></div>')
}

function stepList(node, root) {
  if (!node.children.length) return '<label class="goal-step"><input type="checkbox" data-goal-toggle data-id="' + esc(root) +
      '" data-step="' + esc(node.id) + '"' + checked(node.done) + '><span>' + esc(node.title) +
      (node.body ? '<small>' + esc(node.body) + '</small>' : '') + '</span></label>'
  return '<div class="goal-branch"><strong>' + esc(node.title) + '</strong>' +
    (node.body ? '<p>' + esc(node.body) + '</p>' : '') + node.children.map((child) => stepList(child, root)).join('') + '</div>'
}

export function goals({ data }) {
  return heading('目标', '', add('新建目标', 'goals')) +
    (data.goals.length ? '<div class="goal-list">' + data.goals.map((goal) => '<article class="panel goal-card"><header><div><div class="goal-kind">' +
      (goal.children.length ? '多级目标' : '单个目标') + '</div><h2>' + esc(goal.title) + '</h2><small>' + esc(goal.start) + ' 至 ' + esc(goal.end) +
      '</small></div><strong>' + goal.progress + '%</strong></header><progress value="' + goal.progress +
      '" max="100" aria-label="目标进度"></progress>' + (goal.body ? '<p class="user-text">' + esc(goal.body) + '</p>' : '') +
      (goal.children.length ? '<details><summary>查看子目标</summary>' + goal.children.map((child) => stepList(child, goal.id)).join('') + '</details>' :
      '<label class="goal-step"><input type="checkbox" data-goal-toggle data-id="' + esc(goal.id) + '"' + checked(goal.done) + '>标记已完成</label>') +
      '<div class="actions">' + button('编辑', 'edit', 'data-module="goals" ' + peerAttr(goal.id), 'compact') +
      button('删除', 'delete', 'data-module="goals" ' + peerAttr(goal.id), 'compact subtle') + '</div></article>').join('') + '</div>' : empty('尚无目标')) +
    '<footer class="annual-progress"><div><span>' + data.year + ' 年目标完成率</span><strong>' + data.progress +
    '%</strong></div><progress value="' + data.progress + '" max="100" aria-label="年度目标完成率"></progress></footer>'
}

export function goalNode(node = {}, depth = 1) {
  return '<div class="goal-node" data-goal-node data-id="' + esc(node.id) + '" data-depth="' + depth + '">' +
    '<div class="goal-node-fields"><label class="field"><span>子目标名称</span><input data-goal-title value="' + esc(node.title) + '" maxlength="100" required></label>' +
    '<label class="field wide"><span>子目标内容</span><textarea data-goal-body maxlength="2000" rows="2">' + esc(node.body) + '</textarea></label></div>' +
    '<div class="actions">' + (depth < 5 ? button('添加下一级', 'goal-child', '', 'compact') : '') + button('移除', 'goal-remove', '', 'compact subtle') +
    '</div><div class="goal-children">' + (node.children ?? []).map((child)=>goalNode(child, depth + 1)).join('') + '</div></div>'
}
export function goalEditor(goal, today) {
  const multi = !!goal?.children?.length
  return '<form class="form" data-form="goal" data-id="' + esc(goal?.id) + '"><div class="fields">' +
    field('kind', '目标类型', multi ? 'multi' : 'single', { options: [['single','单个目标'],['multi','多级目标']] }) +
    field('title', '目标名称', goal?.title, { attrs: limit(100) }) +
    field('start', '开始日期', goal?.start ?? today, { type:'date' }) +
    field('end', '结束日期', goal?.end ?? today.slice(0,4) + '-12-31', { type:'date' }) +
    field('body', '目标内容', goal?.body, { type:'textarea', max:4000, rows:3, optional:true }) +
    '</div><fieldset class="goal-group"' + (multi ? '' : ' hidden disabled') + '><legend>子目标</legend><div class="goal-children">' +
    (goal?.children ?? []).map((node) => goalNode(node)).join('') + '</div>' + button('添加子目标', 'goal-child', '', 'compact') + '</fieldset>' + submit('保存目标') + '</form>'
}
export function readGoal(form) {
  const children = (parent) => [...parent.querySelector(':scope > .goal-children').children].map((node) => ({
    id: node.dataset.id || undefined, title: node.querySelector(':scope > .goal-node-fields [data-goal-title]').value,
    body: node.querySelector(':scope > .goal-node-fields [data-goal-body]').value, children: children(node),
  }))
  const values = Object.fromEntries(new FormData(form))
  return { ...values, children: values.kind === 'multi' ? children(form.querySelector('.goal-group')) : [] }
}

export function friends({ data }) {
  const title = heading('好友', '', data?.profile ? button('查找好友', 'find-friend', '', 'primary') : '')
  if (!data || data.error) return title + empty(data?.error ?? '登录后可使用好友和好友空间') + button('账号与同步', 'workspace') + button('刷新', 'social-reload')
  const profile = data.profile
  const friends = data.friends.map((friend) => '<div class="friend-row"><button type="button" class="friend-name" data-action="friend-space" ' + peerAttr(friend.id) +
    '><span class="module-icon">' + ico('friends') + '</span><strong>' + esc(friend.name) + '</strong></button>' +
    button(ico('chat'), 'friend-chat', peerAttr(friend.id) + ' aria-label="发送消息"', 'compact') + '</div>').join('')
  const requests = data.incoming.map((request) => '<div class="friend-row"><strong>' + esc(request.name) + '</strong><div class="actions">' +
    button('同意', 'friend-respond', peerAttr(request.id) + ' data-value="accepted"', 'compact primary') +
    button('拒绝', 'friend-respond', peerAttr(request.id) + ' data-value="rejected"', 'compact') + '</div></div>').join('')
  return title + '<div class="social-layout">' + panel('我的好友', friends || empty('还没有好友'), button('刷新', 'social-reload', '', 'compact')) +
    panel('好友申请', requests || empty('暂无待处理申请')) + panel('好友空间展示', socialForm('profile',
    field('name','昵称',profile.name,{attrs:limit(48)}) + '<p class="muted">勾选的内容仅向已同意的好友展示。</p><div class="fields">' +
    sharing.map(([key,label])=>field(key,label,profile[key],{type:'checkbox'})).join('') + '</div>','保存展示设置')) + '</div>'
}
export const searchFriend = () => socialForm('request', field('email','对方的完整邮箱','',{type:'email',attrs:limit(254)}), '发送好友申请')
export const find = ({ email }) => heading('好友查找', '', '<button type="button" class="button" data-view="friends">查看好友申请</button>') + (email ? panel('邮箱查找',searchFriend()) : empty('请登录后发送好友申请') + button('账号与同步','workspace'))

export function friendSpace(data) {
  const sections = sharing.filter(([key]) => Object.hasOwn(data,key)).map(([key, label]) => {
    const value = data[key]
    const list = key === 'focus' ? '<p class="focus-share">' + esc(value) + ' 分钟</p>' :
      (value.length ? '<ul class="shared-list">' + value.map((item) => '<li><span>' + esc(item.title ?? item.name) + '</span><small>' +
       (key === 'schedule' ? esc(item.date + ' ' + (item.time || '全天')) : key === 'habits' ? item.checked ? '已打卡' : '未打卡' : esc(item.progress) + '%') + '</small></li>').join('') + '</ul>' : empty('暂无记录'))
    return panel(label,list)
  })
  return '<div class="space-head"><strong>' + esc(data.name) + '</strong>' + button(ico('chat') + ' 发消息','friend-chat',peerAttr(data.id),'primary') + '</div>' +
    (sections.join('') || empty('好友暂未公开空间内容'))
}
export function chat(data, peer) {
  return '<div class="chat-feed" role="log" aria-label="聊天记录">' + (data.messages.map((message) =>
    '<p class="chat-bubble' + (message.mine ? ' mine' : '') + '">' + esc(message.body) + '<small>' + localTime(message.at) + '</small></p>').join('') || empty('还没有聊天记录')) + '</div>' +
    socialForm('send',field('body','消息','',{type:'textarea',max:2000,rows:2}),'发送',peerAttr(peer))
}
export function moments({ data }) {
  const title = heading('朋友圈', '', data && !data.error ? button('发布动态','compose-post','','primary') : '')
  if (!data || data.error) return title + empty(data?.error ?? '登录后可查看好友动态') + button('账号与同步','workspace') + button('刷新','social-reload')
  return title + '<div class="moments-feed">' + (data.length ? data.map((post) => '<article class="panel moment"><header><strong>' + esc(post.name) +
    '</strong><small>' + localTime(post.at) + '</small></header><p class="user-text">' + esc(post.body) + '</p>' +
    (/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(post.image) ? '<img class="moment-photo" alt="动态图片" loading="lazy" src="' + esc(post.image) + '">' : '') +
    '<div class="actions">' + button((post.liked ? '♥' : '♡') + ' ' + post.likes, 'post-like', peerAttr(post.id) + ' data-value="' + post.liked +
    '" aria-pressed="' + post.liked + '" aria-label="点赞 ' + post.likes + '"','compact') +
    button('评论','comment-post',peerAttr(post.id),'compact') + (post.mine ? button('删除','remove-post',peerAttr(post.id),'compact subtle') : '') + '</div>' +
    (post.comments.length ? '<ul class="moment-comments">' + post.comments.map((note) => '<li><strong>' + esc(note.name) + '</strong> ' + esc(note.body) + '</li>').join('') + '</ul>' : '') + '</article>').join('') : empty('暂时没有好友动态')) + '</div>'
}
export const compose = () => socialForm('publish', field('body','动态内容','',{type:'textarea',max:2000,rows:4,optional:true}) +
  field('photo','图片（可选）','',{type:'file',optional:true,attrs:'accept="image/jpeg,image/png,image/webp"'}),'发布')
export const comment = (id) => socialForm('comment',field('body','评论','',{type:'textarea',max:500,rows:3}),'发表评论',peerAttr(id))

export async function preparePhoto(file) {
  if (!file) return ''
  if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 12 * 1024 * 1024) throw new Error('请选择不超过 12 MB 的 JPEG、PNG 或 WebP 图片。')
  const picture = await createImageBitmap(file)
  try {
    const ratio = Math.min(1, 1200 / Math.max(picture.width,picture.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1,Math.round(picture.width * ratio))
    canvas.height = Math.max(1,Math.round(picture.height * ratio))
    const context = canvas.getContext('2d', { alpha:false })
    context.fillStyle = '#fff'
    context.fillRect(0,0,canvas.width,canvas.height)
    context.drawImage(picture,0,0,canvas.width,canvas.height)
    for (const quality of [0.83,0.68,0.54,0.38,0.24]) {
      const data = canvas.toDataURL('image/jpeg', quality)
      if (data.length <= 350000) return data
    }
    throw new Error('图片压缩后仍太大，请选择较小的图片。')
  } finally { picture.close() }
}
