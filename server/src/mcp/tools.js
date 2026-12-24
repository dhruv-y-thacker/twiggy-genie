// The tool list. Each tool only names a service call: the rules live in the services.
import { z } from 'zod';
import {
  addToCartSchema,
  cancelOrderSchema,
  menuSchema,
  placeOrderSchema,
  previewSchema,
  searchSchema,
  trackOrderSchema,
  updateCartSchema,
} from '../schemas.js';
import { cartOutput, menuOutput, orderOutput, previewOutput, searchOutput } from './outputs.js';

const READ_ONLY = { readOnlyHint: true, openWorldHint: false };
const CHANGES = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };
const DESTRUCTIVE = { readOnlyHint: false, destructiveHint: true, openWorldHint: false };

export function buildTools({ catalogueService, cartService, checkoutService, orderService }) {
  return [
    {
      name: 'search_restaurants',
      description:
        "Find open restaurants in the user's city with matching dishes. Results are already safe for the user's " +
        'saved diet and allergens. If nothing is found, "excluded" says how many matches were left out and why: tell the user.',
      input: searchSchema,
      output: searchOutput,
      annotations: READ_ONLY,
      run: (user, input) => catalogueService.search(user, input),
    },
    {
      name: 'get_menu',
      description: 'Full menu of one restaurant. Dishes with allowed: false cannot be ordered by this user.',
      input: menuSchema,
      output: menuOutput,
      annotations: READ_ONLY,
      run: (user, input) => catalogueService.getMenu(user, input.restaurant_id),
    },
    {
      name: 'add_to_cart',
      description:
        "Add a dish. Refused if it breaks the user's diet or allergens, or if the restaurant is closed. " +
        'A cart holds one restaurant at a time.',
      input: addToCartSchema,
      output: cartOutput,
      annotations: CHANGES,
      run: (user, input) => cartService.add(user, input),
    },
    {
      name: 'update_cart_item',
      description: 'Set the exact quantity of a dish already in the cart, for example "make it two". 0 removes it.',
      input: updateCartSchema,
      output: cartOutput,
      annotations: { ...CHANGES, idempotentHint: true },
      run: (user, input) => cartService.setQuantity(user, input),
    },
    {
      name: 'clear_cart',
      description: 'Remove everything from the cart.',
      input: z.object({}),
      output: cartOutput,
      annotations: { ...DESTRUCTIVE, idempotentHint: true },
      run: (user) => cartService.clear(user),
    },
    {
      name: 'view_cart',
      description: 'Show the cart with prices, total and delivery time.',
      input: z.object({}),
      output: cartOutput,
      annotations: READ_ONLY,
      run: (user) => cartService.view(user),
    },
    {
      name: 'preview_order',
      description:
        'Check the cart and get a confirmation_id, valid for 10 minutes. Nothing is ordered yet. ' +
        'Show the items, total, delivery time and address to the user and wait for a clear yes.',
      input: previewSchema,
      output: previewOutput,
      annotations: CHANGES,
      run: (user, input) => checkoutService.preview(user, input),
    },
    {
      name: 'place_order',
      description:
        'Place the previewed order. Call it only after the user has seen the preview and said yes. ' +
        'Orders above ₹2,000 are refused the first time: ask the user again, then resend with acknowledge_high_value: true.',
      input: placeOrderSchema,
      output: orderOutput,
      annotations: DESTRUCTIVE,
      run: (user, input) => checkoutService.place(user, input),
    },
    {
      name: 'track_order',
      description: 'Status of an order. Without order_id it returns the latest one.',
      input: trackOrderSchema,
      output: orderOutput,
      annotations: READ_ONLY,
      run: (user, input) => orderService.track(user, input.order_id),
    },
    {
      name: 'cancel_order',
      description: 'Cancel an order. Possible only before the kitchen starts preparing it.',
      input: cancelOrderSchema,
      output: orderOutput,
      annotations: DESTRUCTIVE,
      run: (user, input) => orderService.cancel(user, input.order_id),
    },
  ];
}
