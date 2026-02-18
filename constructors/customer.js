

export class Customer {
  constructor(name = "Guest") {
    this.name = name;
    /** @type {string[]} */
    this.favorites = [];
    /** @type {any[]} */
    this.orderHistory = [];
  }

  isFavorite(productId) {
    return this.favorites.includes(productId);
  }

  toggleFavorite(productId) {
    if (this.isFavorite(productId)) {
      this.favorites = this.favorites.filter((id) => id !== productId);
      return false;
    }
    this.favorites.push(productId);
    return true;
  }

  addOrder(order) {
    this.orderHistory.push(order);
  }
}
