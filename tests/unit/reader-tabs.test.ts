import test from "node:test";
import assert from "node:assert/strict";
import { closeReadersFor } from "../../src/zotero/reader-tabs";

type Tab = { id: string; data?: { itemID?: number } };

function makeWindow(tabs: Tab[], zotero11 = true) {
  const closed: string[] = [];
  const Zotero_Tabs: any = {
    _tabs: tabs,
    libraryTabsAdded: 0,
    getTabIDByItemID: (id: number) => tabs.find((t) => t.data?.itemID === id)?.id,
    close(ids: string | string[]) {
      for (const id of ([] as string[]).concat(ids)) {
        closed.push(id);
        const i = tabs.findIndex((t) => t.id === id);
        if (i >= 0) tabs.splice(i, 1);
      }
    },
  };
  if (zotero11) {
    Zotero_Tabs.getTabIDsByItemID = (id: number) => tabs.filter((t) => t.data?.itemID === id).map((t) => t.id);
    Zotero_Tabs.addLibraryTab = () => { Zotero_Tabs.libraryTabsAdded++; tabs.push({ id: "lib-new" }); return "lib-new"; };
  }
  return { win: { Zotero_Tabs }, tabs, closed };
}

function install(wins: unknown[], readers: unknown[] = []) {
  (globalThis as any).Zotero = { getMainWindows: () => wins, Reader: { _readers: readers } };
}

test("closes duplicate reader tabs in every main window, leaving other items alone", () => {
  const a = makeWindow([{ id: "lib" }, { id: "r1", data: { itemID: 7 } }, { id: "r2", data: { itemID: 7 } }, { id: "o", data: { itemID: 8 } }]);
  const b = makeWindow([{ id: "lib-b" }, { id: "r3", data: { itemID: 7 } }]);
  install([a.win, b.win]);
  closeReadersFor(7);
  assert.deepEqual(a.closed, ["r1", "r2"]);
  assert.deepEqual(b.closed, ["r3"]);
  assert.equal(a.win.Zotero_Tabs.libraryTabsAdded, 0);
});

test("adds a library tab before emptying the last main window so Zotero stays open", () => {
  const a = makeWindow([{ id: "r1", data: { itemID: 7 } }]);
  install([a.win]);
  closeReadersFor(7);
  assert.deepEqual(a.tabs.map((t) => t.id), ["lib-new"]);
});

test("lets a reader-only window close while another main window remains", () => {
  const a = makeWindow([{ id: "r1", data: { itemID: 7 } }]);
  const b = makeWindow([{ id: "r2", data: { itemID: 7 } }]);
  install([a.win, b.win]);
  closeReadersFor(7);
  assert.equal(a.win.Zotero_Tabs.libraryTabsAdded, 0);
  assert.equal(b.win.Zotero_Tabs.libraryTabsAdded, 1);
});

test("Zotero 9/10: single tab lookup plus standalone reader windows", () => {
  const a = makeWindow([{ id: "zotero-pane" }, { id: "r1", data: { itemID: 7 } }], false);
  const closed: string[] = [];
  const readers: any[] = [];
  const reader = (name: string, itemID: number, tabClosed?: boolean) => {
    const r = { itemID, _isTabClosed: tabClosed, close() { closed.push(name); readers.splice(readers.indexOf(r), 1); } };
    return r;
  };
  readers.push(reader("tab", 7, true), reader("w1", 7), reader("w2", 7), reader("other", 8));
  install([a.win], readers);
  closeReadersFor(7);
  assert.deepEqual(a.closed, ["r1"]);
  assert.deepEqual(closed, ["w1", "w2"]);
});
