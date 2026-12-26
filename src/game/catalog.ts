export type DeptId = 'produce' | 'bakery' | 'dry' | 'beverage' | 'household' | 'frozen' | 'dairy';

export interface Dept {
  id: DeptId;
  name: string;
  color: string;
}

export const DEPTS: Record<DeptId, Dept> = {
  produce: { id: 'produce', name: 'Produce', color: '#4c9a2a' },
  bakery: { id: 'bakery', name: 'Bakery', color: '#c9772b' },
  dry: { id: 'dry', name: 'Canned & Dry Goods', color: '#c23b2a' },
  beverage: { id: 'beverage', name: 'Beverages', color: '#7a3fb0' },
  household: { id: 'household', name: 'Household & Cleaning', color: '#1b7f8c' },
  frozen: { id: 'frozen', name: 'Frozen', color: '#2a6fd0' },
  dairy: { id: 'dairy', name: 'Dairy & Eggs', color: '#d99a12' },
};

export type Shape =
  | 'box' | 'can' | 'jar' | 'bottle' | 'jug' | 'carton' | 'bag' | 'loaf' | 'tub' | 'eggs' | 'flat' | 'pack'
  | 'spray' | 'detergent' | 'roll' | 'round' | 'banana' | 'lettuce' | 'carrot' | 'baguette' | 'cake' | 'broccoli';

export type Icon = 'fruit' | 'leaf' | 'wheat' | 'drop' | 'star' | 'snow' | 'bean' | 'cow' | 'bubbles' | 'fish' | 'pizza' | 'cone' | 'sun' | 'egg' | 'swirl';

export interface Product {
  id: string;
  name: string;
  brand: string;
  size: string;
  dept: DeptId;
  aisle: number;
  shape: Shape;
  dim: [number, number, number];
  c1: string;
  c2: string;
  c3: string;
  icon: Icon;
  price: number;
  /** bagging weight in lb-ish units */
  weight: number;
  cold?: 'chill' | 'frozen';
  fragile?: boolean;
  chem?: boolean;
}

type Extra = Partial<Pick<Product, 'cold' | 'fragile' | 'chem'>>;
const P = (
  id: string, name: string, brand: string, size: string, dept: DeptId, aisle: number, shape: Shape,
  dim: [number, number, number], colors: [string, string, string], icon: Icon, price: number, weight: number, x: Extra = {},
): Product => ({ id, name, brand, size, dept, aisle, shape, dim, c1: colors[0], c2: colors[1], c3: colors[2], icon, price, weight, ...x });

const F = { fragile: true } as const;
const CH = { cold: 'chill' } as const;
const FZ = { cold: 'frozen' } as const;
const X = { chem: true } as const;

export const PRODUCTS: Product[] = [
  // 1 Produce
  P('apple', 'Red Apples', 'Sunny Acre', '3 ct', 'produce', 1, 'round', [0.17, 0.16, 0.17], ['#d6261f', '#f2b04a', '#5b3a1c'], 'fruit', 2.99, 2),
  P('orange', 'Navel Oranges', 'Sunny Acre', '3 ct', 'produce', 1, 'round', [0.18, 0.17, 0.18], ['#ff8c1a', '#ffb04d', '#3f7d2a'], 'fruit', 3.49, 2),
  P('banana', 'Bananas', 'Isla Verde', '1 bunch', 'produce', 1, 'banana', [0.3, 0.16, 0.2], ['#ffd531', '#f2bd14', '#6b4a1b'], 'fruit', 1.29, 2),
  P('lettuce', 'Green Lettuce', 'Sunny Acre', '1 head', 'produce', 1, 'lettuce', [0.26, 0.22, 0.26], ['#6fbf3a', '#a5dd63', '#e9f5c9'], 'leaf', 2.29, 1),
  P('tomato', 'Vine Tomatoes', 'Sunny Acre', '1 lb', 'produce', 1, 'round', [0.15, 0.13, 0.15], ['#e8321f', '#ff6a45', '#3f8a2c'], 'fruit', 2.79, 1),
  P('avocado', 'Avocados', 'Isla Verde', '2 ct', 'produce', 1, 'round', [0.14, 0.18, 0.14], ['#3b5a26', '#55762f', '#2b2113'], 'fruit', 2.5, 1),
  P('carrot', 'Carrots', 'Sunny Acre', '1 bunch', 'produce', 1, 'carrot', [0.24, 0.12, 0.34], ['#ff7b1c', '#ff9a3d', '#4d9a2f'], 'leaf', 1.99, 2),
  P('broccoli', 'Broccoli Crowns', 'Sunny Acre', '1 lb', 'produce', 1, 'broccoli', [0.22, 0.22, 0.22], ['#2f7d32', '#9bcf6a', '#cfe6a2'], 'leaf', 2.49, 1),
  P('lemon', 'Lemons', 'Isla Verde', '4 ct', 'produce', 1, 'round', [0.13, 0.13, 0.16], ['#ffe23b', '#fff07d', '#7a8a2a'], 'fruit', 2.2, 1),
  // 2 Bakery
  P('sandwich', 'Sandwich Bread', 'Crumb & Co', '20 oz', 'bakery', 2, 'loaf', [0.22, 0.22, 0.4], ['#e8b36a', '#d93a2b', '#fff3d6'], 'wheat', 3.29, 1, F),
  P('wheat', 'Honey Wheat Loaf', 'Crumb & Co', '20 oz', 'bakery', 2, 'loaf', [0.22, 0.22, 0.4], ['#b9793a', '#2f6d3f', '#ffe9b8'], 'wheat', 3.79, 1, F),
  P('baguette', 'French Baguette', 'Crumb & Co', '1 ct', 'bakery', 2, 'baguette', [0.14, 0.11, 0.5], ['#d99a4e', '#b06a28', '#f4d9a4'], 'wheat', 2.49, 1, F),
  P('bagels', 'Everything Bagels', 'Ringo', '6 ct', 'bakery', 2, 'bag', [0.28, 0.3, 0.16], ['#2c3e63', '#e9b04a', '#ffffff'], 'swirl', 4.19, 1, F),
  P('cake', 'Party Cake', 'Crumb & Co', '8 in', 'bakery', 2, 'cake', [0.36, 0.22, 0.36], ['#ffd7e2', '#ff6f91', '#ffffff'], 'star', 14.99, 3, F),
  P('muffins', 'Blueberry Muffins', 'Crumb & Co', '4 ct', 'bakery', 2, 'flat', [0.32, 0.14, 0.32], ['#6f7fd6', '#f7e3bd', '#ffffff'], 'swirl', 5.49, 1, F),
  // 3 Canned
  P('soup', 'Tomato Soup', 'Pantry Pal', '10.7 oz', 'dry', 3, 'can', [0.17, 0.23, 0.17], ['#d2281c', '#ffffff', '#ffcf3f'], 'fruit', 1.49, 4),
  P('beans', 'Black Beans', 'Casa Luz', '15 oz', 'dry', 3, 'can', [0.17, 0.23, 0.17], ['#26313d', '#f0a21c', '#ffffff'], 'bean', 1.19, 4),
  P('corn', 'Sweet Corn', 'Pantry Pal', '15 oz', 'dry', 3, 'can', [0.17, 0.23, 0.17], ['#2f8f46', '#ffe04a', '#ffffff'], 'sun', 0.99, 4),
  P('tuna', 'Albacore Tuna', 'Harbor Jack', '5 oz', 'dry', 3, 'can', [0.2, 0.13, 0.2], ['#0f5fa8', '#ffffff', '#ffb52e'], 'fish', 2.19, 2),
  P('sauce', 'Marinara Sauce', 'Nonna Pia', '24 oz', 'dry', 3, 'jar', [0.18, 0.32, 0.18], ['#a81e14', '#f6ead0', '#2f7d32'], 'leaf', 3.99, 5),
  P('peanut', 'Peanut Butter', 'Nutty Neighbor', '16 oz', 'dry', 3, 'jar', [0.18, 0.26, 0.18], ['#c07a30', '#d8261c', '#fff0cf'], 'bean', 4.29, 3),
  P('pickles', 'Dill Pickles', 'Crunch Bros', '24 oz', 'dry', 3, 'jar', [0.19, 0.3, 0.19], ['#7fa02c', '#fff7c9', '#24551f'], 'leaf', 3.59, 4),
  P('rice', 'Jasmine Rice', 'Casa Luz', '5 lb', 'dry', 3, 'bag', [0.28, 0.38, 0.16], ['#f7f1e1', '#1f7a4d', '#e0452c'], 'wheat', 7.99, 5),
  // 4 Dry & snacks
  P('oats', 'Honey O Cereal', 'Morning Pop', '12 oz', 'dry', 4, 'box', [0.29, 0.41, 0.12], ['#ffb91f', '#e2411f', '#ffffff'], 'swirl', 4.49, 1),
  P('flakes', 'Berry Flakes', 'Morning Pop', '13 oz', 'dry', 4, 'box', [0.29, 0.41, 0.12], ['#3a57c9', '#ff5d8f', '#ffffff'], 'star', 4.79, 1),
  P('granola', 'Maple Granola', 'Trail & Oak', '11 oz', 'dry', 4, 'box', [0.27, 0.39, 0.12], ['#6b4327', '#f0c987', '#ffffff'], 'wheat', 5.29, 1),
  P('pasta', 'Spaghetti', 'Nonna Pia', '16 oz', 'dry', 4, 'box', [0.16, 0.4, 0.1], ['#1453a1', '#ffd84d', '#ffffff'], 'wheat', 1.89, 2),
  P('mac', 'Mac & Cheese', 'Goldie', '7 oz', 'dry', 4, 'box', [0.2, 0.3, 0.1], ['#ff9d17', '#1f4fa3', '#ffffff'], 'swirl', 1.59, 1),
  P('chips', 'Sea Salt Chips', 'Crunch Bros', '8 oz', 'dry', 4, 'bag', [0.31, 0.4, 0.2], ['#ffd02e', '#d7261d', '#ffffff'], 'sun', 4.29, 1, F),
  P('tortilla', 'Tortilla Chips', 'Casa Luz', '11 oz', 'dry', 4, 'bag', [0.31, 0.4, 0.2], ['#1e6e5c', '#ffb02e', '#ffffff'], 'pizza', 3.99, 1, F),
  P('cookies', 'Choco Cookies', 'Goldie', '14 oz', 'dry', 4, 'flat', [0.34, 0.16, 0.2], ['#5a2f8f', '#d79a56', '#ffffff'], 'swirl', 3.79, 1),
  P('flour', 'Baking Flour', 'Pantry Pal', '5 lb', 'dry', 4, 'box', [0.24, 0.34, 0.17], ['#fbf6ea', '#c8302a', '#26437a'], 'wheat', 3.49, 5),
  // 5 Beverages
  P('cola', 'Cola 12-Pack', 'Fizzwick', '12 × 12 oz', 'beverage', 5, 'pack', [0.42, 0.24, 0.24], ['#c4161c', '#ffffff', '#ffd23f'], 'bubbles', 6.99, 8),
  P('limesoda', 'Lime Soda 12-Pack', 'Fizzwick', '12 × 12 oz', 'beverage', 5, 'pack', [0.42, 0.24, 0.24], ['#1c8f3f', '#e9ff6a', '#ffffff'], 'bubbles', 6.99, 8),
  P('water', 'Spring Water', 'Clearbrook', '1 L', 'beverage', 5, 'bottle', [0.14, 0.4, 0.14], ['#8fd3f2', '#1b6fb5', '#ffffff'], 'drop', 1.29, 3),
  P('juice', 'Apple Juice', 'Sunny Acre', '64 oz', 'beverage', 5, 'bottle', [0.18, 0.4, 0.18], ['#e0a22c', '#b8261c', '#ffffff'], 'fruit', 3.49, 5),
  P('coffee', 'Dark Roast Coffee', 'Night Owl', '12 oz', 'beverage', 5, 'bag', [0.21, 0.36, 0.14], ['#2b1a14', '#e2a03c', '#ffffff'], 'bean', 8.99, 2),
  P('tea', 'Green Tea', 'Night Owl', '20 bags', 'beverage', 5, 'box', [0.24, 0.2, 0.12], ['#7fb069', '#f7f2d8', '#23482e'], 'leaf', 3.99, 1),
  P('grape', 'Grape Soda', 'Fizzwick', '2 L', 'beverage', 5, 'bottle', [0.17, 0.42, 0.17], ['#5a2a99', '#ff77d0', '#ffffff'], 'bubbles', 1.99, 5),
  P('sports', 'Sports Drink', 'Volt', '28 oz', 'beverage', 5, 'bottle', [0.14, 0.36, 0.14], ['#1fb5c9', '#ff6a1f', '#ffffff'], 'star', 1.79, 3),
  // 6 Household
  P('bleach', 'Bleach', 'Brite', '81 oz', 'household', 6, 'detergent', [0.24, 0.4, 0.17], ['#f4f8fb', '#1b57b5', '#ffd23f'], 'bubbles', 5.49, 5, X),
  P('dish', 'Dish Soap', 'Sudsy', '19 oz', 'household', 6, 'bottle', [0.15, 0.34, 0.11], ['#23a8d8', '#ffffff', '#ffd23f'], 'bubbles', 2.99, 2, X),
  P('spray', 'All-Purpose Cleaner', 'Brite', '32 oz', 'household', 6, 'spray', [0.17, 0.4, 0.13], ['#ff7a1a', '#ffffff', '#12834b'], 'drop', 3.99, 2, X),
  P('laundry', 'Laundry Detergent', 'Sudsy', '92 oz', 'household', 6, 'detergent', [0.27, 0.38, 0.18], ['#e2521d', '#ffd23f', '#1649a0'], 'swirl', 11.99, 7, X),
  P('towels', 'Paper Towels', 'Cloudsoft', '2 rolls', 'household', 6, 'roll', [0.36, 0.4, 0.19], ['#eaf4ff', '#5aa2e6', '#ffffff'], 'leaf', 4.99, 2),
  P('tissue', 'Bath Tissue', 'Cloudsoft', '6 rolls', 'household', 6, 'roll', [0.4, 0.36, 0.2], ['#f1e9ff', '#8c6bd6', '#ffffff'], 'swirl', 6.49, 2),
  P('trash', 'Trash Bags', 'Brite', '40 ct', 'household', 6, 'box', [0.28, 0.2, 0.15], ['#333a42', '#9be23a', '#ffffff'], 'star', 8.49, 2),
  // 7 Frozen
  P('icecream', 'Vanilla Ice Cream', 'Polar Pete', '48 oz', 'frozen', 7, 'tub', [0.26, 0.2, 0.26], ['#fff1cc', '#4d2a1c', '#e8a13a'], 'cone', 5.49, 3, FZ),
  P('mint', 'Mint Chip Ice Cream', 'Polar Pete', '48 oz', 'frozen', 7, 'tub', [0.26, 0.2, 0.26], ['#a9ecc8', '#2d4b3d', '#ffffff'], 'cone', 5.49, 3, FZ),
  P('pizza', 'Pepperoni Pizza', 'Nonna Pia', '12 in', 'frozen', 7, 'box', [0.38, 0.38, 0.06], ['#b81f1f', '#ffc93c', '#ffffff'], 'pizza', 6.99, 2, FZ),
  P('peas', 'Frozen Peas', 'Polar Pete', '12 oz', 'frozen', 7, 'bag', [0.26, 0.32, 0.12], ['#1f8f4a', '#d9ffd0', '#ffffff'], 'snow', 1.99, 2, FZ),
  P('waffles', 'Toaster Waffles', 'Morning Pop', '10 ct', 'frozen', 7, 'box', [0.3, 0.24, 0.14], ['#ffc928', '#1f4fa3', '#d9331f'], 'sun', 3.29, 1, FZ),
  P('nuggets', 'Chicken Nuggets', 'Goldie', '32 oz', 'frozen', 7, 'bag', [0.29, 0.36, 0.14], ['#e8491d', '#ffe08a', '#ffffff'], 'star', 7.99, 3, FZ),
  // 8 Dairy
  P('milk', 'Whole Milk Gallon', 'Moo Valley', '1 gal', 'dairy', 8, 'jug', [0.23, 0.39, 0.23], ['#f8fbff', '#d8231c', '#1c4fa0'], 'cow', 3.89, 8, CH),
  P('milk2', '2% Milk Gallon', 'Moo Valley', '1 gal', 'dairy', 8, 'jug', [0.23, 0.39, 0.23], ['#f8fbff', '#1f6fd0', '#1c4fa0'], 'cow', 3.89, 8, CH),
  P('oatmilk', 'Oat Milk', 'Trail & Oak', '64 oz', 'dairy', 8, 'carton', [0.18, 0.4, 0.18], ['#d9c5a0', '#2f5d50', '#ffffff'], 'wheat', 4.49, 4, CH),
  P('eggs', 'Large Eggs', 'Sunny Acre', '12 ct', 'dairy', 8, 'eggs', [0.4, 0.13, 0.2], ['#b9b3a7', '#f3c64b', '#8d8779'], 'egg', 3.99, 1, { ...CH, fragile: true }),
  P('yogurt', 'Strawberry Yogurt', 'Moo Valley', '32 oz', 'dairy', 8, 'tub', [0.2, 0.23, 0.2], ['#ffffff', '#ff5a7f', '#d81f4d'], 'fruit', 4.29, 2, CH),
  P('butter', 'Salted Butter', 'Moo Valley', '1 lb', 'dairy', 8, 'flat', [0.3, 0.11, 0.17], ['#ffe27a', '#1c4fa0', '#ffffff'], 'cow', 4.99, 1, CH),
  P('cheese', 'Cheddar Cheese', 'Goldie', '8 oz', 'dairy', 8, 'flat', [0.3, 0.15, 0.17], ['#ff9f1c', '#8e2016', '#ffffff'], 'star', 3.69, 1, CH),
  P('oj', 'Orange Juice', 'Sunny Acre', '52 oz', 'dairy', 8, 'carton', [0.18, 0.4, 0.18], ['#ff9417', '#ffffff', '#2f8f46'], 'sun', 3.99, 4, CH),
];

export const PRODUCT: Record<string, Product> = Object.fromEntries(PRODUCTS.map((p) => [p.id, p]));
export const isHeavy = (p: Product) => p.weight >= 4;
export const productsInAisle = (a: number) => PRODUCTS.filter((p) => p.aisle === a);

export interface SubOption {
  product: string;
  note: string;
  verdict: 'best' | 'ok' | 'bad';
  reply: string;
}

/** Hand written substitution dilemmas: item -> options. */
export const SUBS: Record<string, { ask: string; options: SubOption[] }> = {
  milk: {
    ask: 'Making pancakes for the kids, need a full gallon!',
    options: [
      { product: 'milk2', note: 'Same brand · same 1 gal size', verdict: 'best', reply: 'Perfect, the kids won’t even notice.' },
      { product: 'oatmilk', note: 'Plant based · half the size', verdict: 'ok', reply: 'Not quite it, but we’ll make do.' },
      { product: 'yogurt', note: 'Same brand · not milk', verdict: 'bad', reply: 'Yogurt? In pancakes? Oh no…' },
    ],
  },
  icecream: {
    ask: 'Birthday tonight. Any Polar Pete is fine, nut free please.',
    options: [
      { product: 'mint', note: 'Same brand · 48 oz · nut free', verdict: 'best', reply: 'Mint chip! Honestly an upgrade.' },
      { product: 'waffles', note: 'Frozen · breakfast item', verdict: 'bad', reply: 'We can’t put candles in waffles…' },
      { product: 'cake', note: 'Dessert · bakery · contains nuts', verdict: 'ok', reply: 'Sweet, but we have to skip the nuts.' },
    ],
  },
  sandwich: {
    ask: 'For school lunches. Must be pre-sliced.',
    options: [
      { product: 'baguette', note: 'Same brand · unsliced', verdict: 'ok', reply: 'Fancy lunches it is, I guess.' },
      { product: 'wheat', note: 'Same brand · 20 oz · sliced', verdict: 'best', reply: 'Great pick. Sliced and healthier!' },
      { product: 'cookies', note: 'Different aisle · 14 oz', verdict: 'bad', reply: 'The school will be calling me.' },
    ],
  },
  soup: {
    ask: 'Cooking for my vegan roommate, need a tomato base.',
    options: [
      { product: 'tuna', note: 'Canned · 5 oz · contains fish', verdict: 'bad', reply: 'Tuna is… definitely not vegan.' },
      { product: 'sauce', note: 'Tomato base · vegan · 24 oz', verdict: 'best', reply: 'Genius. That works even better!' },
      { product: 'corn', note: 'Canned · vegan · no tomato', verdict: 'ok', reply: 'Vegan at least. Thanks for trying.' },
    ],
  },
  cola: {
    ask: 'Game day! Need a 12-pack for the crew.',
    options: [
      { product: 'grape', note: 'Same brand · single 2 L', verdict: 'ok', reply: 'One bottle for ten people. Okay!' },
      { product: 'dish', note: 'Bubbly · not a beverage', verdict: 'bad', reply: 'Please do not serve that to anyone.' },
      { product: 'limesoda', note: 'Same brand · same 12-pack', verdict: 'best', reply: 'Touchdown! The crew loves lime.' },
    ],
  },
  oats: {
    ask: 'My toddler only eats Morning Pop cereal.',
    options: [
      { product: 'flakes', note: 'Same brand · 13 oz cereal', verdict: 'best', reply: 'You just saved breakfast. Thank you!' },
      { product: 'granola', note: 'Other brand · contains nuts', verdict: 'ok', reply: 'We’ll see if the toddler negotiates.' },
      { product: 'coffee', note: 'Breakfast adjacent · caffeine', verdict: 'bad', reply: 'Coffee. For a toddler.' },
    ],
  },
};
