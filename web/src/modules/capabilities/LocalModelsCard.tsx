import { ConsoleCard } from "@/components/console/ConsoleCard";
import { CardTitle, GapBody } from "./PaneBits";
import { DASH, count, recordOf, usePort, type Read } from "./paneApi";

/**
 * 本机模型（只读）。
 *
 * 2026-12-04 之前，这一族读口在台账里被记成「服务端缺席」——当时只打了裸路径
 * `/api/local-models/`（带尾斜杠、无叶子）拿到 404，就当成整族不存在。实测
 * `/api/local-models/{status,hardware,catalog}` 经 9122 同源全部 200，只有
 * `/api/local-models/server`（单模型服务详情）真的 404。于是补这张卡：读的是
 * 「这台机器能不能在本机跑模型」的三件真事——运行时装没装、服务起没起、显存够不够，
 * 外加候选目录。写口（启动 / 下载 / 切换 / 卸载）一律不在本卡开。
 *
 * 三条腿各自 `usePort`、各自失败：一条读不到只让那一行变「—」并在卡底点名，
 * 不把整张卡抹掉。数字全部来自回包，不补 0、不估算；工程串（路由、tag、字节原值）
 * 只进 title。
 */
const STATUS_URL = "/api/local-models/status";
const HARDWARE_URL = "/api/local-models/hardware";
const CATALOG_URL = "/api/local-models/catalog";
const GIB = 1024 * 1024 * 1024;

interface RuntimeRead {
  installed: boolean;
  running: boolean;
  /** 引擎 tag；只进 title。 */
  tag: string | null;
}

interface HardwareRead {
  /** 服务端自带的显存标签，如 36.0 GB。 */
  label: string;
  usableGb: number;
}

interface CatalogRead {
  total: number;
  fits: number;
  downloaded: number;
}

function parseStatus(body: unknown): RuntimeRead | null {
  const rec = recordOf(body);
  if (rec === null) return null;
  const installed = rec.runtime_installed;
  const running = rec.server_running;
  if (typeof installed !== "boolean" || typeof running !== "boolean") return null;
  return { installed, running, tag: typeof rec.tag === "string" ? rec.tag : null };
}

function parseHardware(body: unknown): HardwareRead | null {
  const rec = recordOf(body);
  if (rec === null) return null;
  const label = rec.vram_label;
  const usable = rec.vram_usable_bytes;
  if (typeof label !== "string" || label.trim() === "") return null;
  if (typeof usable !== "number" || !Number.isFinite(usable) || usable < 0) return null;
  return { label: label.trim(), usableGb: Math.round((usable / GIB) * 10) / 10 };
}

function parseCatalog(body: unknown): CatalogRead | null {
  const rec = recordOf(body);
  if (rec === null) return null;
  const models = rec.models;
  if (!Array.isArray(models)) return null;
  let fits = 0;
  let downloaded = 0;
  for (const row of models) {
    const item = recordOf(row);
    if (item === null) continue;
    if (item.fits === true) fits += 1;
    if (item.downloaded === true) downloaded += 1;
  }
  return { total: models.length, fits, downloaded };
}

const NO_ROWS = () => false;
const NO_CANDIDATES = (data: CatalogRead) => data.total === 0;

/** 一行读数：读到就上屏，读不到交给 GapBody 说清是哪一类失败。 */
function Row<T>({
  label,
  read,
  render,
  loading,
  zero,
  title,
}: {
  label: string;
  read: Read<T>;
  render: (data: T) => string;
  loading: string;
  zero: string;
  title?: string;
}) {
  return (
    <tr data-testid="cap-local-row">
      <td className="cap-mut">{label}</td>
      <td className="cap-num" title={title}>
        {read.k === "ready" ? (
          render(read.data)
        ) : (
          <GapBody read={read} loading={loading} zero={zero} />
        )}
      </td>
    </tr>
  );
}

export function LocalModelsCard() {
  const runtime = usePort<RuntimeRead>(STATUS_URL, parseStatus, NO_ROWS, "/api/local-models/status");
  const hardware = usePort<HardwareRead>(HARDWARE_URL, parseHardware, NO_ROWS, "/api/local-models/hardware");
  const catalog = usePort<CatalogRead>(CATALOG_URL, parseCatalog, NO_CANDIDATES, "/api/local-models/catalog");

  const missing = [
    runtime.read.k === "missing" ? { label: "运行时状态", reason: runtime.read.note } : null,
    hardware.read.k === "missing" ? { label: "显存预算", reason: hardware.read.note } : null,
    catalog.read.k === "missing" ? { label: "本机模型目录", reason: catalog.read.note } : null,
  ].filter((item): item is { label: string; reason: string } => item !== null);
  const tag = runtime.read.k === "ready" ? runtime.read.data.tag : null;

  return (
    <ConsoleCard
      label={<CardTitle title="本机模型" />}
      action={<span className="cap-action">只读 · 运行时与硬件预算</span>}
      availability={[...missing, { label: "启动 / 下载 / 切换", reason: "写口未开放，本卡只读" }]}
      note={tag ? `引擎 ${tag}` : undefined}
    >
      <div className="cap-tw">
        <table className="cap-t">
          <thead>
            <tr>
              <th>项</th>
              <th className="cap-num">读数</th>
            </tr>
          </thead>
          <tbody>
            <Row
              label="运行时"
              read={runtime.read}
              loading="正在读取运行时…"
              zero={DASH}
              render={(data) => (data.installed ? "已安装" : "未安装")}
            />
            <Row
              label="推理服务"
              read={runtime.read}
              loading="正在读取服务状态…"
              zero={DASH}
              render={(data) => (data.running ? "运行中" : "未启动")}
            />
            <Row
              label="可用显存"
              read={hardware.read}
              loading="正在读取硬件预算…"
              zero={DASH}
              render={(data) => `${data.usableGb} / ${data.label}`}
            />
            <Row
              label="候选目录"
              read={catalog.read}
              loading="正在读取本机模型目录…"
              zero="目录为空（真零）"
              render={(data) =>
                `${count(data.total)} 个候选 · ${count(data.fits)} 个放得下 · ${count(data.downloaded)} 个已下载`}
            />
          </tbody>
        </table>
      </div>
    </ConsoleCard>
  );
}
