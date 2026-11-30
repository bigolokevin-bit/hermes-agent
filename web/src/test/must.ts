/**
 * 测试辅助器：取不到节点就抛错，而不是静默退回空串。
 *
 * 由来（console-overview-runs 5.5）：很多测试用
 *   const text = (id: string) => q(id)?.textContent ?? "";
 * 取卡内文本。容器选择器写错（例如把 div.console-card 当成 <section>）时，
 * 这个辅助器返回空串，于是「卡内不含某句」这类**否定断言恒真**——
 * 测试看着全绿，实际什么都没验。正因如此，2026-12-01 在 runs 模块里
 * 空过了一批否定断言，靠一次 review 才发现。
 *
 * 现在的约定：测试里凡是「按 testid / 选择器取节点再读文本」的辅助器，
 * 一律走这里的 must()/mustText()，取不到就抛，错误信息带上选择器。
 * 正向断言不受影响（本来就会红），变红的只有此前假真空的否定断言。
 */

/** 断言节点存在并原样返回；缺失时抛错并带上选择器/描述。 */
export function must<T>(value: T | null | undefined, what: string): NonNullable<T> {
  if (value === null || value === undefined) {
    throw new Error(`缺失的节点：${what}（测试辅助器不再把取不到当成空串）`);
  }
  return value as NonNullable<T>;
}

/** 取节点文本（归一化空白并 trim）；节点缺失直接抛错。 */
export function mustText(testid: string, root: ParentNode = document): string {
  const node = root.querySelector(`[data-testid='${testid}']`);
  return must(node, `[data-testid='${testid}']`).textContent?.replace(/\s+/g, " ").trim() ?? "";
}
