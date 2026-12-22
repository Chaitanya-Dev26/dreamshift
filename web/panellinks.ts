import { Tokenizer, type MarkedExtension } from 'marked';

// The desktop panel and the phone panel use the same chat link and PR patterns.
// A bracket is part of an address only in pairs, as in the chat's Markdown: "…/wiki/Mercury_(planet)" is one link, and the
// ")" of "(see https://example.com/a)" is text (as `PAIR` in web/mailview.ts and `terminalLinks`). Chinese and Japanese
// punctuation ends a bare link, as in the chat (`chatLinkEnd`).
export const URL_RE = /\[([^\]]+)\]\((https?:\/\/(?:\([^()\s]*\)|[^)\s])+)\)|(https?:\/\/(?:\([^\s()<>"'`\]，。；！？、【】（）]*\)|[^\s)<>"'`\]，。；！？、【】（）])+)/g;
// The marks of URL_RE: messengers end a link at the same ones (`asideUrls` in server/channels.ts, #7004).
const CJK_END = /[，。；！？、【】（）]/;
/** Chinese and Japanese text has no space after its punctuation, so a bare link ends at it: marked's GFM autolinks run on
 *  to the next space, and "请看 https://example.com/report，明天确认。" linked the rest of the sentence (#7189). The chat's
 *  Markdown (web/md.tsx) uses it; a link without such a mark stays as marked makes it. */
export const chatLinkEnd: MarkedExtension = {
  tokenizer: {
    url(src) {
      const link = Tokenizer.prototype.url.call(this, src);
      const end = link ? link.raw.search(CJK_END) : -1;
      return end > 0 ? Tokenizer.prototype.url.call(this, src.slice(0, end)) : link;
    },
  },
};
export const PR_RE = /^https:\/\/github\.com\/([^/]+\/[^/]+)\/pull\/(\d+)/;
export const LOCAL_RE = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/;
/** A link found in an agent's text, ending where the chat's Markdown (marked's GFM autolinks) ends it: a `.`, `,`, `;`,
 *  `:`, `!` or `?` after it is not part of it, nor the `*`, `_` or `~` of bold, italics or strikethrough around it
 *  (`**http://localhost:5173**`, #4721). The L list, the side panel and a message's artifact links use it; the phone
 *  apps' `ChatLinks` strip the same. */
export const trimLinkEnd = (url: string) => url.replace(/[.,;:!?*_~]+$/, '');
