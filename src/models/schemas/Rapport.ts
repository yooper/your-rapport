import {
  blobToBase64Image,
  findAllMatches,
  getUtcNow,
  sha256,
  sha256FromBlob,
} from "../../utilities/transformers";
import { Artifact } from './Artifact';
import { getUser } from './User';
import { blobToDataUrl, downloadDataUrl} from '../../services/backup_services';
import { db } from '../db/dexieDb';
import { applyBackgroundJobs } from '../../services/discovery_plugin_services';
import { debug } from '../../services/logger_services';
import { Configuration } from './Configuration';
import BulkAutomationUrl from './BulkAutomationUrl';
import { Selector } from './Selector';
import { Tag } from './Tag';
import { SocialComment } from './SocialComment';
import type { SocialCommentCapture } from '../../types';
import { DEFAULT_CASE_MANAGEMENT_UUID } from '../../services/constants';

/**
 * If you have a real Tab type from chrome, prefer that:
 *   type ChromeTab = chrome.tabs.Tab;
 * In non-extension contexts, keep it loose.
 */
export type ChromeTabLike = chrome.tabs.Tab | Record<string, unknown>;

export interface PageInfo {
  url: string;
  title?: string | null;
  text?: string | null; // full-page text (deep save)
  visibleText?: string | null; // visible text (normal save)
  socialCommentCapture?: SocialCommentCapture;
}

export type Relevance = "low" | "medium" | "high";

export interface RapportAttributes {
  tab?: ChromeTabLike;
  socialCommentCapture?: SocialCommentCapture;
  // you can extend this later with capture metadata, timing, etc.
  [k: string]: unknown;
}

export interface RapportInit {
  uuid: string;
  title: string | null;
  url: string;
  domain: string;
  text: string;
  screenshot: string; // base64 (data url or raw)
  createdOn: string | number | Date;
  updatedOn: string | number | Date;
  createdOnLocalTime: string;
  hash: string;
  createdBy: string;
  updatedBy: string;
  length: number;
  attributes: RapportAttributes;
  selectors: unknown[]; // tighten if you have a Selector type
  tags: Tag[];
  caseManagementUuid: string | null;
  note: string | null;
  isImportant: boolean;
  relevance: Relevance;
  bulkAutomation: BulkAutomationUrl | null;
  visibleText: string | null
  artifacts: Artifact[];
}

export class Rapport {
  uuid: string;
  title: string | null;
  url: string;
  domain: string;
  text: string;
  screenshot: string;
  createdOn: string | number | Date;
  updatedOn: string | number | Date;
  createdOnLocalTime: string;
  hash: string;
  createdBy: string;
  updatedBy: string;
  length: number;
  attributes: RapportAttributes;
  selectors: unknown[];
  tags: Tag[];
  caseManagementUuid: string | null;
  note: string | null;
  isImportant: boolean;
  relevance: Relevance;
  bulkAutomation: BulkAutomationUrl | null;
  artifacts: unknown[];
  visibleText: string | null;
  visibleHtml: string | null;

  constructor(init: RapportInit) {
    this.uuid = init.uuid;
    this.title = init.title;
    this.url = init.url;
    this.domain = init.domain;
    this.text = init.text;
    this.screenshot = init.screenshot;
    this.createdOn = init.createdOn;
    this.updatedOn = init.updatedOn;
    this.createdOnLocalTime = init.createdOnLocalTime;
    this.hash = init.hash;
    this.createdBy = init.createdBy;
    this.updatedBy = init.updatedBy;
    this.length = init.length;
    this.attributes = init.attributes;
    this.selectors = init.selectors;
    this.tags = init.tags;
    this.caseManagementUuid = init.caseManagementUuid;
    this.note = init.note;
    this.isImportant = init.isImportant;
    this.relevance = init.relevance;
    this.artifacts = [];
    this.visibleText = init.visibleText;
    this.visibleHtml = init.visibleHtml;
    this.bulkAutomation = init?.bulkAutomation ?? null;
  }

  /**
   * Create a Rapport from a browser tab + pageInfo.
   * Improvements:
   * - Strong typing
   * - URL parsing guard
   * - Always lowercases consistently
   * - deepSave is actually used (your original call passed false)
   */
  static async createFromTab(
    tab: ChromeTabLike,
    pageInfo: PageInfo,
    screenshotBase64: string,
    selectors: Selector[],
    deepSave: boolean
  ): Promise<Rapport> {
    const uuid = crypto.randomUUID();
    const createdOn = getUtcNow();
    const hashInput = pageInfo.socialCommentCapture
      ? `${screenshotBase64}${JSON.stringify(pageInfo.socialCommentCapture.comments)}`
      : screenshotBase64;
    const hash = await sha256(hashInput);

    const domain = Rapport.safeHostname(pageInfo.url);

    const commentText = pageInfo.socialCommentCapture?.comments
      .map((comment) => `${comment.authorName ?? ''} ${comment.text}`)
      .join(' ') ?? '';
    const combinedText =
      `${(pageInfo.title ?? "").toLowerCase()} ` +
      `${Rapport.getText(pageInfo, deepSave)} ${commentText}`.toLowerCase();

    const matchedSelectors = findAllMatches(combinedText, selectors, 1);
    const tags: Tag[] = []
    matchedSelectors.forEach((s => { tags.concat(s.tags)}));
    if (pageInfo.socialCommentCapture) {
      tags.push(
        new Tag('social-comments'),
        new Tag(`social-comments-${pageInfo.socialCommentCapture.platform}`)
      );
    }

    return new Rapport({
      uuid,
      title: pageInfo.title ?? null,
      url: pageInfo.url,
      domain,
      text: combinedText,
      screenshot: screenshotBase64,
      createdOn,
      updatedOn: createdOn,
      createdOnLocalTime: new Date().toLocaleString(),
      hash,
      createdBy: "TODO-CREATE", // Requires auth system
      updatedBy: "TODO-UPDATE", // Requires auth system
      length: screenshotBase64?.length ?? 0,
      attributes: {
        tab,
        ...(pageInfo.socialCommentCapture
          ? { socialCommentCapture: pageInfo.socialCommentCapture }
          : {}),
      },
      selectors: matchedSelectors,
      tags: tags,
      caseManagementUuid: await Rapport.getActiveCaseManagementUuid(),
      note: null,
      isImportant: false,
      relevance: "low",
      bulkAutomation: null,
      artifacts: [],
      visibleText: pageInfo.visibleText ?? null,
      visibleHtml: null
    });
  }

  /**
   * Centralize adding rapports in the db
   * @param rapport
   */
  static async add(rapport: Rapport)
  {
    const storedRapport = await db.transaction(
      'rw',
      db.rapport,
      db.caseManagement,
      db.socialComment,
      async () => {
        const rapportWithCase = await Rapport.ensureCaseAssignment(rapport);
        await db.rapport.add(rapportWithCase);

        const capture = rapportWithCase.attributes.socialCommentCapture;
        if (capture?.comments.length) {
          await db.socialComment.bulkAdd(
            capture.comments.map((comment) =>
              SocialComment.fromSnapshot(comment, capture.platform, rapportWithCase.uuid)
            )
          );
        }
        return rapportWithCase;
      }
    );
    // Queue up the background jobs (fire-and-forget; log when done)
    applyBackgroundJobs(storedRapport, 'create').then(() => {
      debug('background job completed', storedRapport);
      Rapport.sync(storedRapport);
    });
  }

  /**
   * Centralize updating rapports in the db
   * @param rapport
   */
  static async put(rapport: Rapport)
  {
    // TODO: there is a bug with duplication,
    const storedRapport = await db.transaction(
      'rw',
      db.rapport,
      db.caseManagement,
      async () => {
        const rapportWithCase = await Rapport.ensureCaseAssignment(rapport);
        await db.rapport.put(rapportWithCase);
        return rapportWithCase;
      }
    );
    // Queue up the background jobs (fire-and-forget; log when done)
    applyBackgroundJobs(storedRapport, 'update').then(() => {
      debug('background job completed', storedRapport);
      Rapport.sync(storedRapport);
    });
  }

  private static async ensureCaseAssignment(rapport: Rapport): Promise<Rapport> {
    if (
      rapport.caseManagementUuid &&
      (await db.caseManagement.get(rapport.caseManagementUuid))
    ) {
      return rapport;
    }

    const defaultCase = await db.caseManagement.get(DEFAULT_CASE_MANAGEMENT_UUID);
    if (!defaultCase) {
      throw new Error('The default case is missing from the database.');
    }
    return { ...rapport, caseManagementUuid: defaultCase.id };
  }

  /**
   * Backs the data up to the local disk
   * @param rapport
   */
  static async sync(rapport: Rapport){
    // this is a pro feature, the user must be authenticated
    const user = await getUser();
    const configuration = await Configuration.getConfiguration();
    if(!user || !configuration.syncBackgroundEnabled){
      debug('background sync is off', {configuration,user});
      return;
    }

    // only support a strict sync mode initially
    if(configuration.syncBackgroundMode === 'sync'){
      const artifacts = await db.artifact.where('rapportUuid').equals(rapport.uuid).toArray();
      rapport.artifacts = [];
      for(const artifact of artifacts)
      {
        rapport.artifacts.push(await Artifact.serialize(artifact));
      }
      const json = JSON.stringify(rapport ?? {}, null, 2);
      const blob = new Blob([json], { type: "application/json" });
      const dataUrl = await blobToDataUrl(blob);
      const downloadId = await downloadDataUrl(dataUrl, `your_rapport/sync/${rapport.uuid}.json`);
      debug('sync to disk ran', {downloadId})
    }

    // TODO: add a batch mode that runs when an alarm fires
    else if(configuration.syncBackgroundMode === 'batch'){
    }
  }

  /**
   * Create a Rapport from a Blob (image/file).
   * Improvements:
   * - Strong typing
   * - URL parsing guard
   * - Keeps signature open for future text extraction
   */
  static async createFromBlob(
    blob: Blob,
    url: string,
    title: string | null,
    selectors: unknown[] // kept for parity; currently unused here
  ): Promise<Rapport> {
    void selectors; // reserved for future logic (text extraction, matching)

    const uuid = crypto.randomUUID();
    const createdOn = getUtcNow();
    const hash = await sha256FromBlob(blob);
    const domain = Rapport.safeHostname(url);
    const base64 = await blobToBase64Image(blob);

    return new Rapport({
      uuid,
      title,
      url,
      domain,
      text: "",
      screenshot: base64,
      createdOn,
      updatedOn: createdOn,
      createdOnLocalTime: new Date().toLocaleString(),
      hash,
      createdBy: "TODO-CREATE",
      updatedBy: "TODO-UPDATE",
      length: base64?.length ?? 0,
      attributes: {},
      selectors: [],
      tags: [],
      caseManagementUuid: await Rapport.getActiveCaseManagementUuid(),
      note: null,
      isImportant: false,
      relevance: "low",
      bulkAutomation: null,
      artifacts: [],
      visibleText: null
    });
  }

  /**
   * Return the text to be used in search.
   * - deepSave: prefer full page text
   * - otherwise: prefer visible text and split camel case
   */
  static getText(pageInfo: PageInfo, deepSave: boolean): string {
    if (deepSave) {
      return (pageInfo.text ?? "").toLowerCase();
    }
    return Rapport.splitCamelCase(pageInfo.visibleText ?? "").toLowerCase();
  }

  static splitCamelCase(input: string): string {
    return input
      .replace(/([a-z])([A-Z])/g, "$1 $2") // lower → upper: add space
      .replace(/([A-Z])([A-Z][a-z])/g, "$1 $2") // "HTMLParser" → "HTML Parser"
      .trim();
  }

  private static safeHostname(url: string): string {
    try {
      return new URL(url).hostname;
    } catch {
      // Avoid throwing in capture flows; keep something stable.
      return "";
    }
  }

  private static async getActiveCaseManagementUuid(): Promise<string> {
    const configuration = await Configuration.getConfiguration();
    const activeCaseUuid = configuration.activeCaseManagementUuid;
    if (typeof activeCaseUuid === 'string') {
      const activeCase = await db.caseManagement.get(activeCaseUuid);
      if (activeCase) return activeCase.id;
    }

    const defaultCase = await db.caseManagement.get(DEFAULT_CASE_MANAGEMENT_UUID);
    if (!defaultCase) {
      throw new Error('The default case is missing from the database.');
    }
    return defaultCase.id;
  }
}
