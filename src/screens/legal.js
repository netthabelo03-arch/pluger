// Terms, Seller terms, Returns and refunds, and Privacy. The words live in
// legal/content.js; this file only lays them out.

import { el, brand } from '../dom.js';
import { COMPANY, LEGAL_PAGES } from '../legal/content.js';

const LINKS = [['#/terms', 'Terms'], ['#/seller-terms', 'Seller terms'], ['#/returns', 'Returns'], ['#/privacy', 'Privacy']];

function page(key) {
  const doc = LEGAL_PAGES[key](COMPANY);
  return [
    brand(),
    el('nav', { class: 'chips', 'aria-label': 'Legal pages' }, LINKS.map(([href, text]) => el('a', { href, class: 'chip-link chip-link--small', 'aria-current': href === `#/${key}` ? 'true' : 'false', text }))),
    el('h1', { class: 'title', text: doc.title }),
    ...(COMPANY.reviewed ? [] : [el('p', { class: 'notice', text: 'Draft: Pluger’s pilot version. It will be checked by a lawyer before Pluger opens to everyone.' })]),
    el('p', { class: 'lead', text: doc.intro }),
    ...doc.sections.flatMap((s) => [
      // Terms that limit Pluger's risk are shown in a marked box, so nobody can miss them.
      ...(s.important
        ? [el('section', { class: 'legal-important' }, [
          el('h2', { class: 'section-title', text: s.heading }),
          el('ul', { class: 'plain-list' }, s.points.map((text) => el('li', { text }))),
        ])]
        : [
          el('h2', { class: 'section-title', text: s.heading }),
          el('ul', { class: 'plain-list' }, s.points.map((text) => el('li', { text }))),
        ]),
    ]),
    el('a', { href: '#/', class: 'back-link', text: 'Back to Home' }),
  ];
}

export const renderTerms = () => page('terms');
export const renderSellerTerms = () => page('seller-terms');
export const renderReturns = () => page('returns');
export const renderPrivacy = () => page('privacy');
