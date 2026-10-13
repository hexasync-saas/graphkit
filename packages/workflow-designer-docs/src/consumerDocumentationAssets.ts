import type {
  ConsumerDocument,
  ConsumerDocumentationArchiveMember,
  ConsumerDocumentationAsset,
  ConsumerDocumentationAssetDiagnostic,
  ConsumerDocumentationAssetReference,
  ConsumerDocumentationAssetValidation,
  ConsumerDocumentationAssetValidationInput,
  PackedConsumerDocumentationAssetValidationInput,
} from './contracts.js';

export const CONSUMER_DOCUMENTATION_ASSET_ROOT = 'assets/documentation';

const PACKAGE_ARTIFACT = /^@beehexa\/workflow-designer-[a-z-]+$/;
const SHA256_IDENTITY = /^sha256:[a-f0-9]{64}$/;
const URI_SCHEME = /^[A-Za-z][A-Za-z0-9+.-]*:/;
const WINDOWS_ABSOLUTE_PATH = /^[A-Za-z]:[\\/]/;
const HTML_CHARACTER_REFERENCE: Readonly<Record<string, string>> = Object.freeze({
  amp: '&',
  apos: "'",
  bsol: '\\',
  colon: ':',
  gt: '>',
  lt: '<',
  num: '#',
  period: '.',
  quest: '?',
  quot: '"',
  sol: '/',
});

type FetchReference = Readonly<{
  documentId: string;
  locator: string;
  resolutionLocator: string;
  alternativeText?: string;
  caption?: string;
}>;

type HtmlTag = Readonly<{
  name: string;
  closing: boolean;
  start: number;
  end: number;
  attributes: Readonly<Record<string, string>>;
}>;

type HtmlFigure = Readonly<{
  start: number;
  end: number;
  caption?: string;
}>;

const deepFreeze = <T>(value: T): T => {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return value;
  for (const key of Object.keys(value)) deepFreeze((value as Record<string, unknown>)[key]);
  return Object.freeze(value);
};

const blankNonRendered = (value: string): string => value.replace(/[^\n]/g, ' ');

const withoutNonRenderedRegions = (content: string): string => {
  let fence: Readonly<{ marker: '`' | '~'; length: number }> | undefined;
  const lines = content.match(/[^\n]*(?:\n|$)/g) ?? [];
  let rendered = lines.map(line => {
    if (fence !== undefined) {
      const currentFence = fence;
      const trimmed = line.trim();
      const closes = trimmed.length >= currentFence.length
        && [...trimmed].every(character => character === currentFence.marker);
      if (closes) fence = undefined;
      return blankNonRendered(line);
    }
    const opening = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (opening !== undefined) {
      fence = { marker: opening[0] as '`' | '~', length: opening.length };
      return blankNonRendered(line);
    }
    return line;
  }).join('');
  rendered = rendered.replace(/<!--[\s\S]*?-->/g, blankNonRendered);
  rendered = rendered.replace(/<(?:pre|code)\b[^>]*>[\s\S]*?<\/(?:pre|code)\s*>/gi, blankNonRendered);
  rendered = rendered.replace(/(`+)(?!`)([^\n]*?)\1(?!`)/g, blankNonRendered);
  return rendered;
};

const decodeHtmlCharacterReferences = (value: string): string => value.replace(
  /&(?:#(\d+)|#x([a-f0-9]+)|([a-z][a-z0-9]+));/gi,
  (reference, decimal: string | undefined, hexadecimal: string | undefined, named: string | undefined) => {
    if (decimal !== undefined) {
      const codePoint = Number.parseInt(decimal, 10);
      return Number.isSafeInteger(codePoint) && codePoint <= 0x10ffff
        ? String.fromCodePoint(codePoint)
        : reference;
    }
    if (hexadecimal !== undefined) {
      const codePoint = Number.parseInt(hexadecimal, 16);
      return Number.isSafeInteger(codePoint) && codePoint <= 0x10ffff
        ? String.fromCodePoint(codePoint)
        : reference;
    }
    return HTML_CHARACTER_REFERENCE[named?.toLocaleLowerCase('en-US') ?? ''] ?? reference;
  },
);

const normalizeRenderedText = (value: string): string => decodeHtmlCharacterReferences(value)
  .replace(/<[^>]*>/g, '')
  .replace(/\\([\\`*{}\[\]()#+.!_>-])/g, '$1')
  .replace(/\s+/g, ' ')
  .trim();

const markdownCaptionAfter = (content: string, end: number): string | undefined => {
  const following = content.slice(end);
  const match = /^(?:[ \t]*\n)+[ \t]*(?:\*([^*\n]+)\*|_([^_\n]+)_)[ \t]*(?:\n|$)/.exec(following);
  const caption = match?.[1] ?? match?.[2];
  return caption === undefined ? undefined : normalizeRenderedText(caption);
};

const parseMarkdownDestination = (
  content: string,
  openingParenthesis: number,
): Readonly<{ locator: string; end: number }> | undefined => {
  let cursor = openingParenthesis + 1;
  while (cursor < content.length && /[ \t\n]/.test(content[cursor]!)) cursor += 1;
  if (content[cursor] === '<') {
    let escaped = false;
    for (let index = cursor + 1; index < content.length; index += 1) {
      const character = content[index]!;
      if (!escaped && character === '>') {
        const closing = content.indexOf(')', index + 1);
        if (closing < 0) return undefined;
        return {
          locator: content.slice(cursor + 1, index).replace(/\\([\\<>])/g, '$1'),
          end: closing + 1,
        };
      }
      escaped = !escaped && character === '\\';
      if (character !== '\\') escaped = false;
    }
    return undefined;
  }

  let nestedParentheses = 0;
  let escaped = false;
  let locatorEnd: number | undefined;
  let titleQuote: '"' | "'" | undefined;
  for (let index = cursor; index < content.length; index += 1) {
    const character = content[index]!;
    if (escaped) {
      escaped = false;
      continue;
    }
    if (character === '\\') {
      escaped = true;
      continue;
    }
    if (locatorEnd !== undefined) {
      if (titleQuote !== undefined) {
        if (character === titleQuote) titleQuote = undefined;
        continue;
      }
      if (character === '"' || character === "'") {
        titleQuote = character;
        continue;
      }
      if (character === ')') {
        return {
          locator: content.slice(cursor, locatorEnd).replace(/\\([\\()])/g, '$1'),
          end: index + 1,
        };
      }
      continue;
    }
    if (/\s/.test(character) && nestedParentheses === 0) {
      locatorEnd = index;
      continue;
    }
    if (character === '(') {
      nestedParentheses += 1;
      continue;
    }
    if (character === ')') {
      if (nestedParentheses > 0) {
        nestedParentheses -= 1;
        continue;
      }
      return {
        locator: content.slice(cursor, index).replace(/\\([\\()])/g, '$1'),
        end: index + 1,
      };
    }
  }
  return undefined;
};

const markdownImageReferences = (document: ConsumerDocument, content: string): FetchReference[] => {
  const references: FetchReference[] = [];
  const inlinePattern = /!\[([^\]\n]*)\]\(/g;
  for (const match of content.matchAll(inlinePattern)) {
    const parsed = parseMarkdownDestination(content, (match.index ?? 0) + match[0].length - 1);
    if (parsed === undefined) continue;
    const locator = decodeHtmlCharacterReferences(parsed.locator);
    references.push({
      documentId: document.id,
      locator,
      resolutionLocator: locator,
      alternativeText: normalizeRenderedText(match[1] ?? ''),
      caption: markdownCaptionAfter(content, parsed.end),
    });
  }

  const definitions = new Map<string, string>();
  const definitionPattern = /^\s{0,3}\[([^\]]+)\]:\s*(?:<([^>]+)>|(\S+))/gm;
  for (const match of content.matchAll(definitionPattern)) {
    const label = match[1];
    const locator = match[2] ?? match[3];
    if (label === undefined || locator === undefined) continue;
    const normalizedLabel = label.trim().replace(/\s+/g, ' ').toLocaleLowerCase('en-US');
    if (!definitions.has(normalizedLabel)) {
      definitions.set(normalizedLabel, decodeHtmlCharacterReferences(locator));
    }
  }

  const referencedSpans: Readonly<{ start: number; end: number }>[] = [];
  const referencePattern = /!\[([^\]\n]*)\]\[([^\]\n]*)\]/g;
  for (const match of content.matchAll(referencePattern)) {
    const label = (match[2]?.trim().length ? match[2] : match[1])
      ?.trim()
      .replace(/\s+/g, ' ')
      .toLocaleLowerCase('en-US');
    const locator = label === undefined ? undefined : definitions.get(label);
    if (locator === undefined) continue;
    const start = match.index ?? 0;
    const end = start + match[0].length;
    referencedSpans.push({ start, end });
    references.push({
      documentId: document.id,
      locator,
      resolutionLocator: locator,
      alternativeText: normalizeRenderedText(match[1] ?? ''),
      caption: markdownCaptionAfter(content, end),
    });
  }

  const shortcutPattern = /!\[([^\]\n]+)\](?![([])/g;
  for (const match of content.matchAll(shortcutPattern)) {
    const start = match.index ?? 0;
    if (referencedSpans.some(span => start >= span.start && start < span.end)) continue;
    const label = (match[1] ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('en-US');
    const locator = definitions.get(label);
    if (locator === undefined) continue;
    const end = start + match[0].length;
    references.push({
      documentId: document.id,
      locator,
      resolutionLocator: locator,
      alternativeText: normalizeRenderedText(match[1] ?? ''),
      caption: markdownCaptionAfter(content, end),
    });
  }
  return references;
};

const parseHtmlAttributes = (tag: string): Readonly<Record<string, string>> => {
  const attributes: Record<string, string> = {};
  const pattern = /([^\s"'<>\/=]+)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  const nameEnd = /^<\/?\s*[A-Za-z][A-Za-z0-9:-]*/.exec(tag)?.[0].length ?? 0;
  for (const match of tag.slice(nameEnd, -1).matchAll(pattern)) {
    const name = match[1]?.toLocaleLowerCase('en-US');
    if (name === undefined || Object.hasOwn(attributes, name)) continue;
    attributes[name] = match[2] ?? match[3] ?? match[4] ?? '';
  }
  return attributes;
};

const parseHtmlTags = (content: string): readonly HtmlTag[] => {
  const tags: HtmlTag[] = [];
  for (let start = content.indexOf('<'); start >= 0; start = content.indexOf('<', start + 1)) {
    let quote: '"' | "'" | undefined;
    let end = start + 1;
    for (; end < content.length; end += 1) {
      const character = content[end]!;
      if (quote !== undefined) {
        if (character === quote) quote = undefined;
      } else if (character === '"' || character === "'") {
        quote = character;
      } else if (character === '>') {
        break;
      }
    }
    if (end >= content.length) break;
    const raw = content.slice(start, end + 1);
    const identity = /^<\s*(\/?)\s*([A-Za-z][A-Za-z0-9:-]*)/.exec(raw);
    if (identity !== null) {
      tags.push({
        name: identity[2]!.toLocaleLowerCase('en-US'),
        closing: identity[1] === '/',
        start,
        end: end + 1,
        attributes: parseHtmlAttributes(raw),
      });
    }
    start = end;
  }
  return tags;
};

const htmlFigures = (content: string, tags: readonly HtmlTag[]): readonly HtmlFigure[] => {
  const openFigures: HtmlTag[] = [];
  const figures: HtmlFigure[] = [];
  for (const tag of tags) {
    if (tag.name !== 'figure') continue;
    if (!tag.closing) {
      openFigures.push(tag);
      continue;
    }
    const opening = openFigures.pop();
    if (opening === undefined) continue;
    const captionOpening = tags.find(candidate => !candidate.closing
      && candidate.name === 'figcaption'
      && candidate.start > opening.end
      && candidate.end <= tag.start);
    const captionClosing = captionOpening === undefined
      ? undefined
      : tags.find(candidate => candidate.closing
        && candidate.name === 'figcaption'
        && candidate.start >= captionOpening.end
        && candidate.end <= tag.start);
    figures.push({
      start: opening.start,
      end: tag.end,
      ...(captionOpening !== undefined && captionClosing !== undefined
        ? { caption: normalizeRenderedText(content.slice(captionOpening.end, captionClosing.start)) }
        : {}),
    });
  }
  return figures;
};

const containingFigure = (figures: readonly HtmlFigure[], position: number): HtmlFigure | undefined =>
  figures
    .filter(figure => figure.start <= position && position < figure.end)
    .sort((left, right) => right.start - left.start)[0];

const htmlImageReferences = (
  document: ConsumerDocument,
  tags: readonly HtmlTag[],
  figures: readonly HtmlFigure[],
): FetchReference[] => {
  const references: FetchReference[] = [];
  for (const tag of tags) {
    if (tag.closing || (tag.name !== 'img' && tag.name !== 'source')) continue;
    const figure = containingFigure(figures, tag.start);
    const fallbackImage = tag.name === 'source' && figure !== undefined
      ? tags.find(candidate => !candidate.closing
        && candidate.name === 'img'
        && candidate.start >= tag.end
        && candidate.end <= figure.end)
      : undefined;
    const alternativeText = decodeHtmlCharacterReferences(
      tag.attributes.alt ?? fallbackImage?.attributes.alt ?? '',
    );
    const add = (locator: string): void => {
      const renderedLocator = decodeHtmlCharacterReferences(locator);
      references.push({
        documentId: document.id,
        locator,
        resolutionLocator: renderedLocator,
        alternativeText: normalizeRenderedText(alternativeText),
        caption: figure?.caption,
      });
    };
    const src = tag.attributes.src;
    if (src !== undefined) add(src);
    const srcset = tag.attributes.srcset;
    if (srcset !== undefined) {
      for (const candidate of srcset.split(',')) {
        const locator = candidate.trim().split(/\s+/, 1)[0];
        if (locator) add(locator);
      }
    }
  }
  return references;
};

const cssUrlReferences = (
  document: ConsumerDocument,
  content: string,
  tags: readonly HtmlTag[],
  figures: readonly HtmlFigure[],
): FetchReference[] => {
  const references: FetchReference[] = [];
  const pattern = /\burl\(\s*(?:(["'])(.*?)\1|([^\s)'"]+))\s*\)/gi;
  for (const match of content.matchAll(pattern)) {
    const locator = match[2] ?? match[3];
    if (locator === undefined) continue;
    const position = match.index ?? 0;
    const owningTag = tags.find(tag => !tag.closing && tag.start <= position && position < tag.end);
    const renderedLocator = decodeHtmlCharacterReferences(locator);
    references.push({
      documentId: document.id,
      locator,
      resolutionLocator: renderedLocator,
      alternativeText: normalizeRenderedText(
        owningTag?.attributes['aria-label'] ?? owningTag?.attributes.alt ?? '',
      ),
      caption: containingFigure(figures, position)?.caption,
    });
  }
  return references;
};

const fetchReferences = (documents: readonly ConsumerDocument[]): readonly FetchReference[] =>
  documents.flatMap(document => {
    const content = withoutNonRenderedRegions(document.content);
    const tags = parseHtmlTags(content);
    const figures = htmlFigures(content, tags);
    return [
      ...markdownImageReferences(document, content),
      ...htmlImageReferences(document, tags, figures),
      ...cssUrlReferences(document, content, tags, figures),
    ];
  });

const resolveArchiveMember = (locator: string): string | undefined => {
  if (locator.length === 0
    || locator.trim() !== locator
    || locator.startsWith('/')
    || locator.startsWith('\\')
    || locator.startsWith('//')
    || WINDOWS_ABSOLUTE_PATH.test(locator)
    || URI_SCHEME.test(locator)
    || locator.includes('\\')) {
    return undefined;
  }
  const suffix = locator.search(/[?#]/);
  const pathLocator = suffix < 0 ? locator : locator.slice(0, suffix);

  let decoded: string;
  try {
    decoded = decodeURIComponent(pathLocator);
  } catch {
    return undefined;
  }
  if (decoded.startsWith('/')
    || decoded.startsWith('\\')
    || decoded.startsWith('//')
    || WINDOWS_ABSOLUTE_PATH.test(decoded)
    || URI_SCHEME.test(decoded)
    || decoded.includes('\\')) {
    return undefined;
  }

  const segments = decoded.split('/');
  if (segments.some(segment => segment.length === 0 || segment === '.' || segment === '..')
    || !decoded.startsWith(`${CONSUMER_DOCUMENTATION_ASSET_ROOT}/`)) {
    return undefined;
  }
  return `package/${segments.join('/')}`;
};

const diagnostic = (
  code: ConsumerDocumentationAssetDiagnostic['code'],
  documentId: string,
  locator: string,
  message: string,
): ConsumerDocumentationAssetDiagnostic => ({ code, documentId, locator, message });

export const consumerDocumentationAssets: readonly ConsumerDocumentationAsset[] = Object.freeze([]);

const validateAssets = (
  input: ConsumerDocumentationAssetValidationInput,
  archiveMembers: readonly ConsumerDocumentationArchiveMember[] | undefined,
): ConsumerDocumentationAssetValidation => {
  const diagnostics: ConsumerDocumentationAssetDiagnostic[] = [];
  const references: ConsumerDocumentationAssetReference[] = [];
  const assetsByReference = new Map<string, ConsumerDocumentationAsset[]>();
  const archiveMembersByIdentity = new Map<string, ConsumerDocumentationArchiveMember[]>();
  const usedAssets = new Set<ConsumerDocumentationAsset>();

  for (const asset of input.assets) {
    const identity = `${asset.documentId}\u0000${asset.locator}`;
    const matches = assetsByReference.get(identity) ?? [];
    matches.push(asset);
    assetsByReference.set(identity, matches);
  }
  for (const member of archiveMembers ?? []) {
    const identity = `${member.owningArtifact}\u0000${member.member}`;
    const matches = archiveMembersByIdentity.get(identity) ?? [];
    matches.push(member);
    archiveMembersByIdentity.set(identity, matches);
  }

  const fetched = fetchReferences(input.documents);
  for (const reference of fetched) {
    const expectedMember = resolveArchiveMember(reference.resolutionLocator);
    if (expectedMember === undefined) {
      diagnostics.push(diagnostic(
        'DOCS_ASSET_LOCATOR_UNSAFE',
        reference.documentId,
        reference.locator,
        `Document ${reference.documentId} has unsafe offline asset locator ${reference.locator}.`,
      ));
      continue;
    }

    const assets = assetsByReference.get(`${reference.documentId}\u0000${reference.locator}`) ?? [];
    if (assets.length === 0) {
      diagnostics.push(diagnostic(
        'DOCS_ASSET_INVENTORY_MISSING',
        reference.documentId,
        reference.locator,
        `Document ${reference.documentId} has no packed asset inventory row for ${reference.locator}.`,
      ));
      continue;
    }
    if (assets.length !== 1) {
      diagnostics.push(diagnostic(
        'DOCS_ASSET_INVENTORY_DUPLICATE',
        reference.documentId,
        reference.locator,
        `Document ${reference.documentId} has ${assets.length} packed asset inventory rows for ${reference.locator}.`,
      ));
      continue;
    }

    const asset = assets[0]!;
    usedAssets.add(asset);
    references.push({
      documentId: reference.documentId,
      locator: reference.locator,
      owningArtifact: asset.owningArtifact,
      archiveMember: asset.archiveMember,
    });

    if (!PACKAGE_ARTIFACT.test(asset.owningArtifact)
      || asset.archiveMember !== expectedMember
      || !SHA256_IDENTITY.test(asset.sha256)
      || !Number.isSafeInteger(asset.bytes)
      || asset.bytes < 0) {
      diagnostics.push(diagnostic(
        'DOCS_ASSET_INVENTORY_INVALID',
        reference.documentId,
        reference.locator,
        `Document ${reference.documentId} has invalid packed asset metadata for ${reference.locator}; expected archive member ${expectedMember}.`,
      ));
    }
    const renderedAlternativeText = reference.alternativeText?.trim() ?? '';
    const renderedCaption = reference.caption?.trim() ?? '';
    if (renderedAlternativeText.length === 0 || renderedCaption.length === 0) {
      diagnostics.push(diagnostic(
        'DOCS_ASSET_ACCESSIBILITY_MISSING',
        reference.documentId,
        reference.locator,
        `Document ${reference.documentId} asset ${reference.locator} requires rendered nonblank alternative text and caption.`,
      ));
    } else if (asset.alternativeText.trim() !== renderedAlternativeText
      || asset.caption.trim() !== renderedCaption) {
      diagnostics.push(diagnostic(
        'DOCS_ASSET_ACCESSIBILITY_MISMATCH',
        reference.documentId,
        reference.locator,
        `Document ${reference.documentId} asset ${reference.locator} accessibility metadata does not match its rendered alternative text and caption.`,
      ));
    }

    if (archiveMembers !== undefined) {
      const archived = archiveMembersByIdentity.get(
        `${asset.owningArtifact}\u0000${asset.archiveMember}`,
      ) ?? [];
      if (archived.length === 0) {
        diagnostics.push(diagnostic(
          'DOCS_ASSET_ARCHIVE_MEMBER_MISSING',
          reference.documentId,
          reference.locator,
          `Document ${reference.documentId} asset ${reference.locator} is not shipped as ${asset.archiveMember} in ${asset.owningArtifact}.`,
        ));
      } else if (archived.length !== 1) {
        diagnostics.push(diagnostic(
          'DOCS_ASSET_ARCHIVE_MEMBER_DUPLICATE',
          reference.documentId,
          reference.locator,
          `Document ${reference.documentId} asset ${reference.locator} resolves to ${archived.length} archive members.`,
        ));
      } else if (archived[0]!.sha256 !== asset.sha256 || archived[0]!.bytes !== asset.bytes) {
        diagnostics.push(diagnostic(
          'DOCS_ASSET_ARCHIVE_MEMBER_DRIFT',
          reference.documentId,
          reference.locator,
          `Document ${reference.documentId} asset ${reference.locator} does not match the shipped archive bytes.`,
        ));
      }
    }
  }

  for (const asset of input.assets) {
    if (!usedAssets.has(asset)) {
      diagnostics.push(diagnostic(
        'DOCS_ASSET_UNREFERENCED',
        asset.documentId,
        asset.locator,
        `Packed asset inventory row ${asset.documentId}:${asset.locator} is not referenced by its document.`,
      ));
    }
  }

  return deepFreeze({
    ok: diagnostics.length === 0,
    figureCount: fetched.length,
    references,
    diagnostics,
  });
};

export const validateConsumerDocumentationAssets = (
  input: ConsumerDocumentationAssetValidationInput,
): ConsumerDocumentationAssetValidation => validateAssets(input, undefined);

export const validatePackedConsumerDocumentationAssets = (
  input: PackedConsumerDocumentationAssetValidationInput,
): ConsumerDocumentationAssetValidation => validateAssets(input, input.archiveMembers);
