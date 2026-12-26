/**
 * 关闭某个附件的全部阅读器标签(就地写回 PDF 之前必须先关)。
 *
 * Zotero 11 起同一附件可以有多个阅读器标签,并分布在多个主窗口里;而且窗口的
 * 最后一个标签关掉时窗口会随之关闭——若那是唯一的主窗口,整个 Zotero 就退出了。
 */

type TabsLike = {
  _tabs?: Array<{ id: string; data?: { itemID?: number } }>;
  getTabIDByItemID?: (id: number) => string | undefined;
  /** Zotero 11+ */
  getTabIDsByItemID?: (id: number) => string[];
  /** Zotero 11+ */
  addLibraryTab?: (opts?: { select?: boolean }) => string;
  close: (ids: string | string[]) => void;
};

export type ReaderInstanceLike = {
  itemID?: number;
  _isTabClosed?: boolean;
  close?: () => void;
};

export function readerList(): ReaderInstanceLike[] {
  return (Zotero as unknown as { Reader?: { _readers?: ReaderInstanceLike[] } }).Reader?._readers || [];
}

function tabIDsFor(tabs: TabsLike, itemID: number): string[] {
  if (tabs.getTabIDsByItemID) return Array.from(tabs.getTabIDsByItemID(itemID));
  const id = tabs.getTabIDByItemID?.(itemID);
  return id ? [id] : [];
}

export function closeReadersFor(itemID: number): void {
  const wins = (Zotero.getMainWindows() as unknown as Array<{ Zotero_Tabs?: TabsLike }>).slice();
  let openWindows = wins.length;
  for (const win of wins) {
    const tabs = win.Zotero_Tabs;
    if (!tabs) continue;
    const ids = tabIDsFor(tabs, itemID);
    if (!ids.length) continue;
    const emptiesWindow = !!tabs._tabs?.length && tabs._tabs.every((tab) => ids.includes(tab.id));
    if (emptiesWindow) {
      // 还有别的主窗口就让它照常关掉;最后一个主窗口要先补一个文库标签,否则 Zotero 会退出
      if (openWindows > 1) openWindows--;
      else tabs.addLibraryTab?.({ select: true });
    }
    tabs.close(ids);
  }
  // Zotero 9/10 的独立阅读器窗口不在标签栏里;_readers 会在关闭时被改动,先拷贝
  for (const r of readerList().slice()) {
    if (r.itemID === itemID && !r._isTabClosed) r.close?.();
  }
}
