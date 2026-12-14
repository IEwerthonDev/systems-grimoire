import type { ProblemCopy } from '../../schema/problem';
import type { MissionId } from '../types';
import { F1_P99_TEXT_EN } from './f1-url-shortener';

/** English player-facing copy of the five v2 problems; Portuguese lives in each sheet's ProblemDefinition. */
export const MISSION_PROBLEM_COPY_EN: Record<MissionId, ProblemCopy> = {
  'url-shortener': {
    company: 'Kingdom Scribe',
    title: 'URL shortener',
    description:
      "I'm the kingdom's Scribe. Scroll addresses are huge and nobody can pass them on. I want each one turned into a short seal that leads to the original address, and fast, even when a link spreads across the whole kingdom.",
    constraints: [
      '100 million new links a day, each read ~10 times',
      `Redirect with ${F1_P99_TEXT_EN}`,
      'Availability ≥ 99.9%',
      'Short code of at most 7 characters, with no collisions',
      'Links kept for 5 years (~90 TB)',
    ],
    suggestedRequirements: {
      functional: ['Create a short link from a long address', 'Redirect the short code to the original address', 'Optional link expiry'],
      nonFunctional: [
        '100 million new links a day (~1,160 writes/s)',
        '10 reads per write (~11,600 reads/s)',
        `Redirect with ${F1_P99_TEXT_EN}`,
        'Availability ≥ 99.9%',
        'Code of at most 7 characters',
      ],
    },
  },
  'rate-limiter': {
    company: 'Citadel',
    title: 'Rate limiter',
    description:
      "The Citadel's API sits behind a single gate. When the fair opens, the crowd quadruples in seconds, and part of it is robots. We want the gate standing: abusers get 'come back later', honest users don't even notice.",
    constraints: [
      '5,000 req/s at base and ×4 peaks within seconds',
      'Part of the traffic is robots (excess from a few keys)',
      'Limit check with p99 ≤ 10 ms; the whole API with p99 ≤ 100 ms',
      'Never count twice across servers',
      'Availability ≥ 99.9% for legitimate traffic (429s on the excess do not count as errors)',
      "Cost within the mission's cap",
    ],
    suggestedRequirements: {
      functional: [
        'Limit requests per API key within a window',
        "Answer 429 with 'Retry-After' above the limit",
        'Requests that can wait (reports, statements) go to a queue',
        'Rules per plan',
      ],
      nonFunctional: ['5,000 req/s at base, ×4 peaks', 'Limit check with p99 ≤ 10 ms', 'One count across servers', 'Availability ≥ 99.9% for legitimate traffic'],
    },
  },
  'chat-system': {
    company: 'Raven Post',
    title: 'Chat system',
    description:
      "The Raven Post wants to swap ravens for instant messages, like the messaging apps you use. One-to-one and group chats, an 'online' indicator, and whoever is offline gets everything when they come back.",
    constraints: [
      '50 million users a day, 40 messages each (~23,000 messages/s)',
      '5 to 10 million connections open at the same time',
      'Delivery with p99 ≤ 200 ms for online users',
      'No message lost; ordering kept within a conversation',
      '~400 GB of history a day',
    ],
    suggestedRequirements: {
      functional: ['One-to-one and group messages (up to 100 people)', 'Delivery to offline users when they reconnect', 'Online / last seen status', 'Conversation history'],
      nonFunctional: ['~23,000 messages/s and 5 million open connections', 'Delivery with p99 ≤ 200 ms for online users', 'No message lost', 'Ordering kept within a conversation'],
    },
  },
  'news-feed': {
    company: 'Village Board',
    title: 'News feed',
    description:
      'The Village Board is where everyone posts and follows people. When they open it, each person wants the most interesting posts from the people they follow, right away. The catch: the Royal Bard has 10 million followers.',
    constraints: [
      '~300 thousand timeline reads per second against ~6 thousand posts per second',
      'Open the timeline with p99 ≤ 150 ms',
      'A post reaches followers within 5 s',
      'Accounts with millions of followers must not stall the system',
    ],
    suggestedRequirements: {
      functional: ['Post text (and images)', 'See a timeline with posts from people you follow', 'Ordered by relevance, recent first', 'Follow and unfollow'],
      nonFunctional: ['~300 thousand reads/s and ~6 thousand posts/s', 'Open the timeline with p99 ≤ 150 ms', 'Post visible to followers within 5 s', 'An account with 10 million followers stalls nobody'],
    },
  },
  'delivery-app': {
    company: 'Kingdom Caravans',
    title: 'Food delivery app',
    description:
      'The Kingdom Caravans deliver food across the capital. The customer orders, the kitchen accepts, the nearest free caravan is called, everyone follows it on the map and payment closes at the end. At lunch it all happens at once: nobody pays twice and no order goes to two caravans.',
    constraints: [
      '100 thousand drivers online at peak, position every 4 s (~25,000 positions/s)',
      '~300 orders per second at lunch, ~6 state changes each',
      'Find a caravan with p99 ≤ 300 ms',
      'An order never goes to two caravans; charge exactly once',
      'Availability ≥ 99.9% on the order path, Friday lunch (2×) included',
    ],
    suggestedRequirements: {
      functional: [
        'Driver sends position every 4 s',
        'Customer sees caravans and the order on the map',
        'Order moves through states (placed, accepted, caravan called, on the way, delivered, cancelled)',
        'Assign the nearest free caravan',
        'Charge at the end',
      ],
      nonFunctional: ['~25,000 positions/s and ~300 orders/s', 'Find a caravan with p99 ≤ 300 ms', 'An order never goes to two caravans', 'Charge exactly once', 'Availability ≥ 99.9% on the order path'],
    },
  },
};
