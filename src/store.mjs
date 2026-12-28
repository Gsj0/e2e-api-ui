// In-memory order store. Nothing persists, which is the point: a fresh process is a fresh shop.
export function createStore() {
  const orders = [];
  let nextId = 1;
  return {
    list() {
      return orders.slice();
    },
    get(id) {
      return orders.find((o) => o.id === id) ?? null;
    },
    add({ customer, sku, quantity }) {
      const order = { id: `ord_${nextId++}`, customer, sku, quantity, status: 'open' };
      orders.push(order);
      return order;
    },
  };
}
