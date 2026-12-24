import { day, shift, fail } from './core.mjs'
import { financeActions, financeView, habitActions, holidayActions, holidayView, noteActions, ordered, plannerView, schedule, taskActions } from './organize.mjs'
import { cycleActions, cycleView, healthActions, healthView, sleepActions, sleepView } from './wellbeing.mjs'
import { advanceFocus, focusActions, focusView } from './focus.mjs'
import { ledgerActions, ledgerView } from './ledger.mjs'
import { goalsAction, goalsView } from './goals.mjs'

const modules = {
  tasks: taskActions, goals: goalsAction, notes: noteActions, holidays: holidayActions, habits: habitActions, finance: financeActions,
  health: healthActions, sleep: sleepActions, cycle: cycleActions, focus: focusActions, ledger: ledgerActions,
}

export function createBusiness(store) {
  function tick(now) {
    const timer = store.read((state) => state.focus.timer)
    if (timer?.status === 'running' && now >= timer.endsAt) store.change((state) => advanceFocus(state, now))
  }
  return {
    query(module, options = {}, now = Date.now()) {
      tick(now)
      if (module === 'focus-timer') return store.read((state) => state.focus.timer)
      const state = store.read()
      const today = day(now)
      const period = options.period ?? (module === 'sleep' ? 'week' : 'day')
      switch (module) {
        case 'goals': return goalsView(state.goals, today)
        case 'tasks': return { tasks: ordered(state.tasks), categories: state.categories }
        case 'schedule': return { today, tasks: schedule(state, today) }
        case 'planner': return plannerView(state.tasks, options.date, period, today)
        case 'notes': return { notes: state.notes.slice().sort((a, b) => b.updatedAt - a.updatedAt), types: state.noteTypes }
        case 'holidays': return holidayView(state.holidays, today)
        case 'habits': return state.habits
        case 'finance': return financeView(state, today)
        case 'ledger': return ledgerView(state, options.date, period, today)
        case 'health': return healthView(state, today, options.date)
        case 'sleep': return sleepView(state, today, period)
        case 'cycle': return cycleView(state, today)
        case 'focus': return focusView(state, today, period, now)
        case 'today': {
          const sorted = ordered(state.tasks)
          const pending = sorted.filter((task) => task.date === today && task.status === 'open')
          const upcoming = sorted.filter((task) => task.status === 'open' && task.date >= today && task.time && +new Date(task.date + 'T' + task.time) >= now).slice(0, 3)
          const health = healthView(state, today)
          const exerciseGoal = health.profile?.exerciseGoal ?? null
          return {
            today, tomorrow: shift(today, 1), pending, upcoming,
            priority: pending.filter((task) => task.quadrant === 0),
            done: sorted.filter((task) => task.status === 'done' && day(task.closedAt) === today),
            overdue: sorted.filter((task) => task.status === 'open' && (task.date < today || (task.date === today && task.time && +new Date(task.date + 'T' + task.time) < now))),
            delayed: sorted.filter((task) => task.changes.some((event) => event.type === 'delay' && day(event.at) === today)),
            calories: {
              intake: health.intake, exercise: health.exercise, net: health.net,
              intakeGoal: health.estimate?.target ?? null, exerciseGoal,
              intakeStatus: health.estimate ? (health.intake ? (health.intake <= health.estimate.target ? '在摄入预算内' : '超出摄入预算') : '暂无摄入记录') : '尚未设定摄入目标',
              exerciseStatus: exerciseGoal ? (health.exercise >= exerciseGoal ? '已达运动目标' : '未达运动目标') : '尚未设定运动目标',
            },
          }
        }
        default: return fail('未知业务模块。')
      }
    },
    execute(module, action, data, now = Date.now()) {
      if (!Object.hasOwn(modules, module)) fail('未知业务模块。')
      if (!data || typeof data !== 'object' || Array.isArray(data)) fail('操作参数无效。')
      tick(now)
      return store.change((state) => {
        const result = modules[module](state, action, data, now)
        state.events.push({ module, action, record: result.id ?? null, at: now })
        return result
      })
    },
  }
}
