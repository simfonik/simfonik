// Line ends that are not "\n". Text pasted from a notes app can end its lines with Unicode's line separator
// (U+2028): a browser shows that as nothing, and whatever splits on "\n" sees one long line. The rest here are
// what else Unicode calls a line end: a carriage return with its line feed or without, vertical tab, form feed,
// next line (U+0085), and the paragraph separator (U+2029).
const LINE_ENDS = /\r\n?|[\v\f\x85\u2028\u2029]/g;

/** The text with every kind of line end made "\n". */
export const lineBreaks = (text: string) => text.replace(LINE_ENDS, '\n');
