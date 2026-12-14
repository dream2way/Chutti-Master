import type { NotificationItem, StudyTask } from '@/types/domain';

export const INITIAL_STUDY_TASKS: StudyTask[] = [
  {
    id: 'task-1',
    title: 'Revise Mathematics algebraic identities',
    subject: 'Mathematics',
    durationMinutes: 20,
    scheduledTime: '9:30 AM',
    completed: false,
  },
  {
    id: 'task-2',
    title: 'Read Science: Plants and photosynthesis',
    subject: 'Science',
    durationMinutes: 25,
    scheduledTime: '11:00 AM',
    completed: false,
  },
  {
    id: 'task-3',
    title: 'Daily English speaking (5 sentences)',
    subject: 'English',
    durationMinutes: 10,
    scheduledTime: '5:00 PM',
    completed: true,
  },
];

export const INITIAL_NOTIFICATIONS: NotificationItem[] = [
  {
    id: 'n1',
    title: 'Weekly revision reminder',
    detail: 'Revisit Science Chapter 3 (Photosynthesis) for 15 minutes today.',
    timeLabel: '10m ago',
    unread: true,
    href: '/student/learning',
  },
  {
    id: 'n2',
    title: 'Parent portal preview',
    detail: 'Class/medium changes require verified guardian approval in production.',
    timeLabel: '1h ago',
    unread: true,
    href: '/parent',
  },
  {
    id: 'n3',
    title: 'Curriculum review status',
    detail: 'TN State Board 2026–27 Class 8 metadata queued for rights verification.',
    timeLabel: 'Yesterday',
    unread: false,
    href: '/curriculum',
  },
];
