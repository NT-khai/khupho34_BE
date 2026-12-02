import { Injectable } from '@nestjs/common';
import { FeedbackNotifications } from '../feedback/feedback-notifications.js';
import { feedbacks_status, users_role } from '../generated/prisma/enums.js';
import { PresenceService } from '../presence/presence.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

const vnDayKey = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Ho_Chi_Minh',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const vnDayLabel = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  day: '2-digit',
  month: '2-digit',
});

export type ActivityItem = {
  id: string;
  type: 'post' | 'comment' | 'feedback' | 'resolution';
  title: string;
  subtitle: string;
  timestamp: string;
  href: string;
};

@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly presence: PresenceService,
    private readonly notifications: FeedbackNotifications,
  ) {}

  async getOverview() {
    const client = this.prisma.client;
    const now = Date.now();
    const sevenDaysAgo = new Date(now - 7 * 86_400_000);
    const chartWindowStart = new Date(now - 8 * 86_400_000);

    const [
      postsAgg,
      postsLast7Days,
      commentsTotal,
      resolutionsAgg,
      feedbackGroups,
      categoriesData,
      bannersTotal,
      bannersActive,
      userGroups,
      topPostsRaw,
      unresolvedFeedbacks,
      resolvedFeedbacks,
      recentPosts,
      recentComments,
      recentFeedbacks,
      recentResolutions,
    ] = await Promise.all([
      client.posts.aggregate({
        _count: { id: true },
        _sum: { likes_count: true },
      }),
      client.posts.count({ where: { published_at: { gte: sevenDaysAgo } } }),
      client.comments.count(),
      client.resolutions.aggregate({
        _count: { id: true },
        _sum: { likes_count: true },
      }),
      client.feedbacks.groupBy({
        by: ['status'],
        _count: { id: true },
      }),
      client.categories.findMany({
        select: {
          name: true,
          slug: true,
          posts: {
            select: {
              likes_count: true,
              _count: { select: { comments: true } },
            },
          },
        },
        orderBy: [{ name: 'asc' }],
      }),
      client.banners.count(),
      client.banners.count({ where: { status: 'active' } }),
      client.users.groupBy({
        by: ['role'],
        _count: { id: true },
      }),
      client.posts.findMany({
        select: {
          id: true,
          title: true,
          likes_count: true,
          published_at: true,
          categories: { select: { name: true, slug: true } },
          _count: { select: { comments: true } },
        },
        orderBy: [{ likes_count: 'desc' }, { id: 'desc' }],
        take: 15,
      }),
      client.feedbacks.findMany({
        where: {
          status: {
            in: [feedbacks_status.PENDING, feedbacks_status.PROCESSING],
          },
        },
        select: {
          id: true,
          title: true,
          sender_name: true,
          location: true,
          status: true,
          created_at: true,
        },
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        take: 6,
      }),
      client.feedbacks.findMany({
        where: { status: feedbacks_status.RESOLVED },
        select: {
          id: true,
          title: true,
          sender_name: true,
          location: true,
          status: true,
          updated_at: true,
        },
        orderBy: [{ updated_at: 'desc' }, { id: 'desc' }],
        take: 6,
      }),
      client.posts.findMany({
        where: { created_at: { gte: chartWindowStart } },
        select: {
          id: true,
          title: true,
          created_at: true,
          categories: { select: { name: true } },
        },
        orderBy: { created_at: 'desc' },
        take: 60,
      }),
      client.comments.findMany({
        where: { created_at: { gte: chartWindowStart } },
        select: {
          id: true,
          full_name: true,
          content: true,
          created_at: true,
          posts: { select: { id: true, title: true } },
        },
        orderBy: { created_at: 'desc' },
        take: 60,
      }),
      client.feedbacks.findMany({
        where: { created_at: { gte: chartWindowStart } },
        select: {
          id: true,
          title: true,
          sender_name: true,
          status: true,
          created_at: true,
        },
        orderBy: { created_at: 'desc' },
        take: 60,
      }),
      client.resolutions.findMany({
        select: { id: true, title: true, created_at: true },
        orderBy: { created_at: 'desc' },
        take: 5,
      }),
    ]);

    const publicVisitors = this.presence.getActiveVisitors(now);
    const adminOnline = Math.max(1, this.notifications.getActiveAdminCount());

    const feedbackCounts = {
      pending: 0,
      processing: 0,
      resolved: 0,
    };
    for (const row of feedbackGroups) {
      if (row.status === feedbacks_status.PENDING) {
        feedbackCounts.pending = row._count.id;
      } else if (row.status === feedbacks_status.PROCESSING) {
        feedbackCounts.processing = row._count.id;
      } else if (row.status === feedbacks_status.RESOLVED) {
        feedbackCounts.resolved = row._count.id;
      }
    }
    const feedbackUnresolved =
      feedbackCounts.pending + feedbackCounts.processing;
    const feedbackTotal = feedbackUnresolved + feedbackCounts.resolved;

    let admins = 0;
    let members = 0;
    for (const row of userGroups) {
      if (row.role === users_role.SUPER_ADMIN) admins = row._count.id;
      else members = row._count.id;
    }

    const dailyMap = new Map<
      string,
      {
        date: string;
        label: string;
        posts: number;
        comments: number;
        feedbacks: number;
      }
    >();
    for (let offset = 6; offset >= 0; offset--) {
      const d = new Date(now - offset * 86_400_000);
      const key = vnDayKey.format(d);
      dailyMap.set(key, {
        date: key,
        label: vnDayLabel.format(d),
        posts: 0,
        comments: 0,
        feedbacks: 0,
      });
    }
    for (const item of recentPosts) {
      const bucket = dailyMap.get(vnDayKey.format(item.created_at));
      if (bucket) bucket.posts++;
    }
    for (const item of recentComments) {
      const bucket = dailyMap.get(vnDayKey.format(item.created_at));
      if (bucket) bucket.comments++;
    }
    for (const item of recentFeedbacks) {
      const bucket = dailyMap.get(vnDayKey.format(item.created_at));
      if (bucket) bucket.feedbacks++;
    }

    const engagementByCategory = categoriesData.map((category) => {
      let likesCount = 0;
      let commentsCount = 0;
      for (const post of category.posts) {
        likesCount += post.likes_count;
        commentsCount += post._count.comments;
      }
      return {
        name: category.name,
        slug: category.slug,
        postsCount: category.posts.length,
        likesCount,
        commentsCount,
      };
    });

    const topPosts = topPostsRaw
      .map((post) => ({
        id: post.id.toString(),
        title: post.title,
        categoryName: post.categories.name,
        likesCount: post.likes_count,
        commentsCount: post._count.comments,
        publishedAt: post.published_at,
      }))
      .sort(
        (a, b) =>
          b.likesCount + b.commentsCount - (a.likesCount + a.commentsCount),
      )
      .slice(0, 5);

    const activities: ActivityItem[] = [
      ...recentPosts.slice(0, 5).map((item) => ({
        id: 'post-' + item.id.toString(),
        type: 'post' as const,
        title: item.title,
        subtitle: `Bài viết mới · ${item.categories.name}`,
        timestamp: item.created_at.toISOString(),
        href: '/admin/posts',
      })),
      ...recentComments.slice(0, 5).map((item) => ({
        id: 'comment-' + item.id.toString(),
        type: 'comment' as const,
        title: `${item.full_name} đã bình luận`,
        subtitle: `Trên bài "${item.posts.title}"`,
        timestamp: item.created_at.toISOString(),
        href: `/admin/posts/${item.posts.id.toString()}/comments`,
      })),
      ...recentFeedbacks.slice(0, 5).map((item) => ({
        id: 'feedback-' + item.id.toString(),
        type: 'feedback' as const,
        title: item.title,
        subtitle: `Phản ánh từ ${item.sender_name}`,
        timestamp: item.created_at.toISOString(),
        href: `/admin/feedbacks?feedback=${item.id.toString()}`,
      })),
      ...recentResolutions.map((item) => ({
        id: 'resolution-' + item.id.toString(),
        type: 'resolution' as const,
        title: item.title,
        subtitle: 'Ban hành nghị quyết mới',
        timestamp: item.created_at.toISOString(),
        href: '/admin/resolutions',
      })),
    ]
      .sort(
        (a, b) =>
          new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
      )
      .slice(0, 8);

    return {
      generatedAt: new Date(now).toISOString(),
      activeUsers: {
        total: publicVisitors + adminOnline,
        publicVisitors,
        adminOnline,
      },
      summary: {
        posts: {
          total: postsAgg._count.id,
          totalLikes: postsAgg._sum.likes_count ?? 0,
          totalComments: commentsTotal,
          publishedLast7Days: postsLast7Days,
        },
        resolutions: {
          total: resolutionsAgg._count.id,
          totalLikes: resolutionsAgg._sum.likes_count ?? 0,
        },
        feedbacks: {
          total: feedbackTotal,
          pending: feedbackCounts.pending,
          processing: feedbackCounts.processing,
          resolved: feedbackCounts.resolved,
          unresolved: feedbackUnresolved,
        },
        categories: {
          total: categoriesData.length,
        },
        banners: {
          total: bannersTotal,
          active: bannersActive,
        },
        users: {
          total: admins + members,
          admins,
          members,
        },
      },
      dailyActivity: Array.from(dailyMap.values()),
      engagementByCategory,
      topPosts,
      feedbackLists: {
        unresolved: unresolvedFeedbacks.map((item) => ({
          id: item.id.toString(),
          title: item.title,
          senderName: item.sender_name,
          location: item.location,
          status: item.status,
          timestamp: item.created_at.toISOString(),
        })),
        resolved: resolvedFeedbacks.map((item) => ({
          id: item.id.toString(),
          title: item.title,
          senderName: item.sender_name,
          location: item.location,
          status: item.status,
          timestamp: item.updated_at.toISOString(),
        })),
      },
      recentActivities: activities,
    };
  }
}
