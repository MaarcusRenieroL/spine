import type { FinanceIouPayload, IouDirection, IouStatus } from "@spine/types";
import type { SqliteParam } from "../sqlite/executor.js";
import type { LocalDatabase } from "../sqlite/local-store.js";
import type { LocalEntityRecord } from "../sqlite/registry.js";

export interface CreateIouInput {
  person_name: string;
  contact_id?: string | null;
  direction: IouDirection;
  total_amount_paise: number;
  settled_amount_paise?: number;
  currency?: string;
  note?: string | null;
  occurred_at_ms?: number;
  due_at_ms?: number | null;
  account_id?: string | null;
  trigger_blocking_alert?: boolean;
}

export interface UpdateIouInput {
  person_name?: string;
  contact_id?: string | null;
  direction?: IouDirection;
  total_amount_paise?: number;
  settled_amount_paise?: number;
  note?: string | null;
  due_at_ms?: number | null;
  status?: IouStatus;
  account_id?: string | null;
  trigger_blocking_alert?: boolean;
}

export interface IouSummary {
  total_lent_outstanding_paise: number;
  total_borrowed_outstanding_paise: number;
  net_paise: number;
  open_count: number;
}

function getIouPayload(record: LocalEntityRecord): FinanceIouPayload {
  return record.payload as unknown as FinanceIouPayload;
}

export class IouService {
  constructor(private readonly db: LocalDatabase) {}

  async createIou(input: CreateIouInput): Promise<LocalEntityRecord> {
    const nowMs = Date.now();
    const total = Math.max(1, Math.round(input.total_amount_paise));
    const settled = Math.min(total, Math.max(0, Math.round(input.settled_amount_paise ?? 0)));
    const status: IouStatus = settled >= total ? "SETTLED" : settled > 0 ? "PARTIAL" : "OPEN";

    const payload: FinanceIouPayload = {
      person_name: input.person_name.trim(),
      contact_id: input.contact_id ?? null,
      direction: input.direction,
      total_amount_paise: total,
      settled_amount_paise: settled,
      currency: input.currency ?? "INR",
      note: input.note ?? null,
      occurred_at_ms: input.occurred_at_ms ?? nowMs,
      due_at_ms: input.due_at_ms ?? null,
      status,
      account_id: input.account_id ?? null,
      trigger_blocking_alert: input.trigger_blocking_alert ?? false,
    };

    return this.db.upsertEntity("finance_iou", payload, { nowMs });
  }

  async updateIou(iouId: string, input: UpdateIouInput): Promise<LocalEntityRecord | null> {
    const existing = await this.db.getEntity("finance_iou", iouId);
    if (!existing) return null;

    const current = getIouPayload(existing);
    const total = Math.max(1, Math.round(input.total_amount_paise ?? current.total_amount_paise));
    const settled = Math.min(
      total,
      Math.max(0, Math.round(input.settled_amount_paise ?? current.settled_amount_paise)),
    );
    const status: IouStatus =
      input.status ?? (settled >= total ? "SETTLED" : settled > 0 ? "PARTIAL" : "OPEN");

    const merged: FinanceIouPayload = {
      ...current,
      ...input,
      person_name: (input.person_name ?? current.person_name).trim(),
      total_amount_paise: total,
      settled_amount_paise: settled,
      status,
    };

    return this.db.upsertEntity("finance_iou", merged, { id: iouId });
  }

  async deleteIou(iouId: string): Promise<boolean> {
    return this.db.deleteEntity("finance_iou", iouId);
  }

  async getIou(iouId: string): Promise<LocalEntityRecord | null> {
    return this.db.getEntity("finance_iou", iouId);
  }

  async listIous(
    options: {
      status?: IouStatus;
      direction?: IouDirection;
      limit?: number;
      offset?: number;
    } = {},
  ): Promise<LocalEntityRecord[]> {
    const where: Partial<Record<string, SqliteParam>> = {};
    if (options.status) where.status = options.status;
    if (options.direction) where.direction = options.direction;

    const rows = await this.db.listEntities("finance_iou", {
      where: where as Readonly<Partial<Record<string, SqliteParam>>>,
      limit: options.limit,
      offset: options.offset,
    });

    return rows.sort((a, b) => getIouPayload(b).occurred_at_ms - getIouPayload(a).occurred_at_ms);
  }

  async recordSettlement(iouId: string, amountPaise: number): Promise<LocalEntityRecord | null> {
    const existing = await this.getIou(iouId);
    if (!existing) return null;

    const current = getIouPayload(existing);
    const delta = Math.max(0, Math.round(amountPaise));
    const nextSettled = Math.min(current.total_amount_paise, current.settled_amount_paise + delta);
    const nextStatus: IouStatus =
      nextSettled >= current.total_amount_paise ? "SETTLED" : nextSettled > 0 ? "PARTIAL" : "OPEN";

    return this.db.upsertEntity(
      "finance_iou",
      {
        ...current,
        settled_amount_paise: nextSettled,
        status: nextStatus,
      },
      { id: iouId },
    );
  }

  async getSummary(): Promise<IouSummary> {
    const all = await this.listIous({ limit: 1000 });
    let lentOutstanding = 0;
    let borrowedOutstanding = 0;
    let openCount = 0;

    for (const row of all) {
      const p = getIouPayload(row);
      const remaining = Math.max(0, p.total_amount_paise - p.settled_amount_paise);
      if (p.status !== "SETTLED" && remaining > 0) {
        openCount += 1;
        if (p.direction === "LENT") lentOutstanding += remaining;
        else borrowedOutstanding += remaining;
      }
    }

    return {
      total_lent_outstanding_paise: lentOutstanding,
      total_borrowed_outstanding_paise: borrowedOutstanding,
      net_paise: lentOutstanding - borrowedOutstanding,
      open_count: openCount,
    };
  }
}
