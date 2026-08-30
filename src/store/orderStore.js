'use strict';

/**
 * In-memory runtime store for orders.
 *
 * This is the service's live application data, not seed or sample data: the
 * store starts empty on every boot and only ever contains orders that a
 * client actually created. Swapping this for a database later means replacing
 * this one module.
 */
class OrderStore {
  constructor() {
    /** @type {Map<string, object>} */
    this.orders = new Map();
  }

  /** Insertion-ordered list, newest first, optionally filtered by status. */
  list({ status, limit, offset } = {}) {
    let all = Array.from(this.orders.values());
    if (status) {
      all = all.filter(order => order.status === status);
    }
    all.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));

    const total = all.length;
    const start = offset ?? 0;
    const end = limit === undefined ? undefined : start + limit;
    return { items: all.slice(start, end), total };
  }

  get(id) {
    return this.orders.get(id);
  }

  has(id) {
    return this.orders.has(id);
  }

  save(order) {
    this.orders.set(order.id, order);
    return order;
  }

  delete(id) {
    return this.orders.delete(id);
  }

  /** Counts per status, used by the metrics endpoint. */
  countsByStatus() {
    const counts = {};
    for (const order of this.orders.values()) {
      counts[order.status] = (counts[order.status] ?? 0) + 1;
    }
    return counts;
  }

  get size() {
    return this.orders.size;
  }
}

module.exports = { OrderStore };
