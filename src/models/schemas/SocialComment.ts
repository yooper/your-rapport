import type {
  SocialCommentPlatform,
  SocialCommentSnapshot,
} from '../../types';

export interface SocialCommentInit {
  uuid?: string;
  createdOn?: Date;
  commentMadeOn: string | null;
  username: string | null;
  userUuid: string | null;
  rapportUuid: string;
  platform: SocialCommentPlatform;
  platformCommentId: string;
  parentCommentId: string | null;
  authorUrl: string | null;
  text: string;
  reactions: number | null;
  rawHtml: string;
  tags: Tag[];

}

export class SocialComment {
  uuid: string;
  createdOn: Date;
  commentMadeOn: string | null;
  username: string | null;
  userUuid: string | null;
  rapportUuid: string;
  platform: SocialCommentPlatform;
  platformCommentId: string;
  parentCommentId: string | null;
  authorUrl: string | null;
  text: string;
  reactions: number | null;
  rawHtml: string;
  tags: Tag[];

  constructor(init: SocialCommentInit) {
    this.uuid = init.uuid ?? crypto.randomUUID();
    this.createdOn = init.createdOn ?? new Date();
    this.commentMadeOn = init.commentMadeOn;
    this.username = init.username;
    this.userUuid = init.userUuid;
    this.rapportUuid = init.rapportUuid;
    this.platform = init.platform;
    this.platformCommentId = init.platformCommentId;
    this.parentCommentId = init.parentCommentId;
    this.authorUrl = init.authorUrl;
    this.text = init.text;
    this.reactions = init.reactions;
    this.rawHtml = init.rawHtml;
    this.tags = init.tags ?? [];
  }

  static fromSnapshot(
    snapshot: SocialCommentSnapshot,
    platform: SocialCommentPlatform,
    rapportUuid: string,
    userUuid: string | null = null
  ): SocialComment {
    return new SocialComment({
      commentMadeOn: snapshot.timestamp,
      username: snapshot.authorName,
      userUuid,
      rapportUuid,
      platform,
      platformCommentId: snapshot.id,
      parentCommentId: snapshot.parentCommentId,
      authorUrl: snapshot.authorUrl,
      text: snapshot.text,
      reactions: snapshot.reactions,
      rawHtml: snapshot.rawHtml,
      tags: [],
    });
  }
}
