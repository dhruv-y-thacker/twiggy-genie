export const DIETS = [
  { value: 'veg', label: 'Vegetarian' },
  { value: 'jain', label: 'Jain' },
  { value: 'eggetarian', label: 'Vegetarian + egg' },
  { value: 'nonveg', label: 'Everything' },
];
export const ALLERGENS = [
  { value: 'gluten', label: 'Gluten' },
  { value: 'dairy', label: 'Dairy' },
  { value: 'soy', label: 'Soy' },
  { value: 'peanut', label: 'Peanut' },
  { value: 'tree_nut', label: 'Tree nuts' },
  { value: 'egg', label: 'Egg' },
  { value: 'shellfish', label: 'Shellfish' },
];
export const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];

export const labelOf = (list, value) => list.find((item) => item.value === value)?.label ?? value;
export const rupees = (amount) => `₹${Number(amount).toLocaleString('en-IN')}`;
