// 모의투자 · 이슈브리핑 서버 경로 — 모의투자 앱과 공부 앱이 똑같이 쓰는 파일 (고치면 양쪽에 복사)
// 공부 앱은 모의투자 경로 앞에 /mock 을 붙여 부름 (영어 쪽 /calendar 등과 겹치지 않게)
import * as E from './econ';
import * as M from './mock';
import type { Env } from './db';

export const NONE = Symbol('none');
const ok = { ok: true };
type B = Record<string, unknown>;

export async function econRoute(env: Env, path: string, method: string, b: B, q: URLSearchParams): Promise<unknown> {
  if (method === 'GET') {
    if (path === '/econ/market') return (await E.market(env, q.get('month')));
    if (path === '/econ/stocks') return (await E.stocks(env));
    if (path === '/econ/stock') return (await E.stock(env, q.get('id')));
    if (path === '/econ/study') return (await E.study(env));
    if (path === '/econ/articles') return (await E.articlesAll(env, q.get('kw')));
    if (path === '/econ/lecture') return (await E.lecture(env, q.get('id')));
    if (path === '/econ/terms/today') return (await E.termsToday(env));
    if (path === '/econ/quiz') return (await E.quizList(env, q.get('lecture'), q.get('due') === '1'));
    if (path === '/econ/today') return (await E.econToday(env));
    if (path === '/econ/settings') return (await E.settings(env));
  } else {
    if (path === '/econ/value') return ((await E.setValue(env, b.itemId, b.date, b.value), ok));
    if (path === '/econ/event') return ((await E.addEvent(env, b.date, b.title), ok));
    if (path === '/econ/event/delete') return ((await E.delEvent(env, b.id), ok));
    if (path === '/econ/trade') return ((await E.saveTrade(env, b), ok));
    if (path === '/econ/trade/delete') return ((await E.delTrade(env, b.id), ok));
    if (path === '/econ/article') return (await E.saveArticle(env, b));
    if (path === '/econ/article/result') return ((await E.saveArticleResult(env, b), ok));
    if (path === '/econ/article/delete') return ((await E.delArticle(env, b.id), ok));
    if (path === '/econ/lecture') return (await E.saveLecture(env, b));
    if (path === '/econ/lecture/delete') return ((await E.delLecture(env, b.id), ok));
    if (path === '/econ/lecture/note') return ((await E.saveLectureNote(env, b.id, b.note), ok));
    if (path === '/econ/term/start') return ((await E.termStart(env, b.ids), ok));
    if (path === '/econ/term/review') return ((await E.termReview(env, b.id, b.ok), ok));
    if (path === '/econ/quiz/answer') return (await E.quizAnswer(env, b.id, b.pick));
    if (path === '/econ/group') return ((await E.saveGroup(env, b), ok));
    if (path === '/econ/group/delete') return ((await E.delGroup(env, b.id), ok));
    if (path === '/econ/item') return ((await E.saveItem(env, b), ok));
    if (path === '/econ/item/hide') return ((await E.hideItem(env, b.id), ok));
    if (path === '/econ/move') return ((await E.moveThing(env, b.kind, b.id, b.dir), ok));
    if (path === '/econ/group/order') return ((await E.orderGroups(env, b.ids), ok));
  }
  return NONE;
}

export async function mockRoute(env: Env, path: string, method: string, b: B, q: URLSearchParams): Promise<unknown> {
  if (method === 'GET') {
    if (path === '/account') return (await M.account(env));
    if (path === '/prices/auto') return (await M.autoPrices(env, q.get('force') === '1'));
    if (path === '/stock') return (await M.stockDetail(env, q.get('id')));
    if (path === '/trades') return (await M.tradesAll(env));
    if (path === '/journal') return (await M.journalDay(env, q.get('date')));
    if (path === '/journal-week') return (await M.journalWeek(env, q.get('date')));
    if (path === '/notice') return (await M.getNotice(env));
    if (path === '/month-text') return (await M.monthText(env, q.get('month')));
    if (path === '/journals') return (await M.journalList(env, q.get('month')));
    if (path === '/calendar') return (await M.calendar(env, q.get('month')));
    if (path === '/journal-hide') return (await M.journalHide(env));
  } else {
    if (path === '/cash') return ((await M.addCash(env, b), ok));
    if (path === '/cash/delete') return ((await M.delCash(env, b.id), ok));
    if (path === '/stock') return ((await M.saveStock(env, b), ok));
    if (path === '/stop-rule') return ((await M.saveStopRule(env, b), ok));
    if (path === '/bench') return ((await M.saveBench(env, b), ok));
    if (path === '/stock/stop') return ((await M.saveStockStop(env, b), ok));
    if (path === '/stock/hide') return ((await M.hideStock(env, b.id), ok));
    if (path === '/watch') return await M.addWatch(env, b);
    if (path === '/trade') return ((await M.saveTrade(env, b), ok));
    if (path === '/trade/delete') return ((await M.delTrade(env, b.id), ok));
    if (path === '/journal') return { ...ok, ...(await M.saveJournal(env, b)) };
    if (path === '/journal-hide') return await M.setJournalHide(env, b);
    if (path === '/plan-hide') return await M.setPlanHide(env, b);
    if (path === '/notice') return ((await M.saveNotice(env, b), ok));
    if (path === '/schedule') return ((await M.saveSchedule(env, b.date, b.schedule), ok));
  }
  return NONE;
}
