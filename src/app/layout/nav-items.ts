export type NavSection = 'OVERVIEW' | 'OPERATIONS' | 'MANAGE' | 'ADMIN';

export interface NavItem {
  label: string;
  path: string;
  icon: string;
  section: NavSection;
  adminOnly?: boolean;
}

export const NAV_ITEMS: NavItem[] = [
  // ======================= OVERVIEW =======================
  {
    label: 'Dashboard',
    path: '/dashboard',
    section: 'OVERVIEW',
    icon: 'M3 12l9-9 9 9M4 10v10h16V10',
  },
  {
    label: 'Reports',
    path: '/reports',
    section: 'OVERVIEW',
    icon: 'M3 3v18h18M8 15l3-4 3 2 4-6',
    adminOnly: true,
  },

  // ======================= OPERATIONS =======================
  {
    label: 'Requests',
    path: '/request',
    section: 'OPERATIONS',
    icon: 'M9 11l3 3L22 4M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11',
  },
  {
    label: 'Inventory',
    path: '/inventory',
    section: 'OPERATIONS',
    icon: 'M3 21V9l9-5 9 5v12M2 21h20M8 21v-7h8v7M8 17h8',
  },
  {
    label: 'Orders',
    path: '/orders',
    section: 'OPERATIONS',
    icon: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2',
  },
  {
    label: 'Sales',
    path: '/sales',
    section: 'OPERATIONS',
    icon: 'M7 7h.01M7 3h5a1.99 1.99 0 011.41.59l7 7a2 2 0 010 2.82l-5 5a2 2 0 01-2.82 0l-7-7A1.99 1.99 0 013 8V4a1 1 0 011-1z',
  },
  {
    label: 'Stock count',
    path: '/stock-count',
    section: 'OPERATIONS',
    icon: 'M9 11l3 3 8-8M20 12v7a2 2 0 01-2 2H6a2 2 0 01-2-2V5a2 2 0 012-2h9',
  },

  // ======================= MANAGE =======================
  {
    label: 'Products',
    path: '/products',
    section: 'MANAGE',
    icon: 'M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4',
  },
  {
    label: 'Locations',
    path: '/objects',
    section: 'MANAGE',
    icon: 'M12 21s6-5.33 6-11a6 6 0 10-12 0c0 5.67 6 11 6 11zM12 12a2 2 0 100-4 2 2 0 000 4z',
    adminOnly: true,
  },
  {
  label: 'Suppliers',
  path: '/suppliers',
  section: 'MANAGE',
  icon: 'M3 7h11v10H3zM14 10h4l3 3v4h-7zM7 17a2 2 0 104 0M16 17a2 2 0 104 0',
  adminOnly: true,
},
    {
    label: 'Data',
    path: '/data',
    section: 'MANAGE',
    icon: 'M4 7c0-1.66 3.58-3 8-3s8 1.34 8 3-3.58 3-8 3-8-1.34-8-3zM4 7v10c0 1.66 3.58 3 8 3s8-1.34 8-3V7M4 12c0 1.66 3.58 3 8 3s8-1.34 8-3',
    adminOnly: true,
  },

  // ======================= ADMIN =======================
  {
    label: 'Users',
    path: '/users',
    section: 'ADMIN',
    icon: 'M17 20h5v-2a4 4 0 00-3-3.87M9 20H4v-2a4 4 0 013-3.87m6-1.13a4 4 0 10-4-4 4 4 0 004 4z',
    adminOnly: true,
  },
  {
    label: 'Settings',
    path: '/settings',
    section: 'ADMIN',
    icon: 'M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z M15 12a3 3 0 11-6 0 3 3 0 016 0z',
    adminOnly: true,
  },
];
