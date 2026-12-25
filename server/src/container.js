// The one place where parts are wired together. Services receive what they need,
// so they never import the database and tests can hand them simple fakes.
import { createLlm } from './agent/llm.js';
import { connectTools } from './agent/toolClient.js';
import { createCartRepository } from './repositories/cartRepository.js';
import { createCatalogueRepository, withCityCache } from './repositories/catalogueRepository.js';
import { createConfirmationRepository } from './repositories/confirmationRepository.js';
import { createConversationRepository } from './repositories/conversationRepository.js';
import { createOrderRepository } from './repositories/orderRepository.js';
import { createTokenRepository } from './repositories/tokenRepository.js';
import { createUserRepository } from './repositories/userRepository.js';
import { createCartService } from './services/cartService.js';
import { createCatalogueService } from './services/catalogueService.js';
import { createChatService } from './services/chatService.js';
import { createCheckoutService } from './services/checkoutService.js';
import { createOrderService } from './services/orderService.js';
import { createTokenService } from './services/tokenService.js';
import { createUserService } from './services/userService.js';

const CITY_CACHE_MS = 60_000;

export function buildServices({ stageMs, llm }) {
  const users = createUserRepository();
  const tokens = createTokenRepository();
  const catalogue = withCityCache(createCatalogueRepository(), { ttlMs: CITY_CACHE_MS });

  const carts = createCartRepository();
  const orders = createOrderRepository();
  const cartService = createCartService({ carts, catalogue });
  const tokenService = createTokenService({ tokens, users });

  return {
    cartService,
    checkoutService: createCheckoutService({
      cartService,
      carts,
      confirmations: createConfirmationRepository(),
      orders,
      stageMs,
    }),
    orderService: createOrderService({ orders, stageMs }),
    catalogueService: createCatalogueService({ catalogue }),
    tokenService,
    chatService: createChatService({
      conversations: createConversationRepository(),
      cartService,
      tokenService,
      llm: createLlm(llm),
      connectTools,
    }),
    userService: createUserService({ users }),
  };
}
