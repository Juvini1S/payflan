export interface TextSegment {
  type: "text" | "url";
  value: string;
}

const URL_REGEX = /https?:\/\/[^\s<>()]+/gi;
const TRAILING_PUNCT_REGEX = /[.,;:!?\])]+$/;

/**
 * Safely splits plain text into literal text segments and http/https URL segments.
 * Strips trailing sentence punctuation from detected URLs so links stay valid.
 */
export function splitTextWithUrls(input: string): TextSegment[] {
  const segments: TextSegment[] = [];
  let lastIndex = 0;

  for (const match of input.matchAll(URL_REGEX)) {
    const raw = match[0];
    const start = match.index ?? 0;

    if (start > lastIndex) {
      segments.push({ type: "text", value: input.slice(lastIndex, start) });
    }

    const cleanedUrl = raw.replace(TRAILING_PUNCT_REGEX, "");
    const trailing = raw.slice(cleanedUrl.length);

    if (cleanedUrl.startsWith("http://") || cleanedUrl.startsWith("https://")) {
      segments.push({ type: "url", value: cleanedUrl });
    } else {
      segments.push({ type: "text", value: cleanedUrl });
    }

    if (trailing) {
      segments.push({ type: "text", value: trailing });
    }

    lastIndex = start + raw.length;
  }

  if (lastIndex < input.length) {
    segments.push({ type: "text", value: input.slice(lastIndex) });
  }

  return segments;
}

function escapeHtmlBasic(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Escapes HTML and converts http/https URLs into clickable anchor tags for emails.
 */
export function linkifyToSafeHtml(
  input: string,
  linkColor = "#0f766e",
): string {
  return splitTextWithUrls(input)
    .map((seg) => {
      if (seg.type === "url") {
        const safeHref = escapeHtmlBasic(seg.value);
        return `<a href="${safeHref}" target="_blank" rel="noopener noreferrer" style="color:${escapeHtmlBasic(linkColor)};font-weight:600;text-decoration:underline;word-break:break-all;">${safeHref}</a>`;
      }
      return escapeHtmlBasic(seg.value).replace(/\r?\n/g, "<br />");
    })
    .join("");
}
