import React, { useState } from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import Icon from '@/components/ui/icon';
import { useTranslation } from 'react-i18next';
import { Link } from '@inertiajs/react';

interface NotificationItem {
    id: string;
    titleEn: string;
    titleUr: string;
    descEn: string;
    descUr: string;
    timeEn: string;
    timeUr: string;
    type: 'warning' | 'info' | 'success';
    href: string;
    unread: boolean;
}

export function NotificationPopover() {
    const { t, i18n } = useTranslation();
    const isUrdu = i18n.language === 'ur';

    const [notifications, setNotifications] = useState<NotificationItem[]>([
        {
            id: 'notif-1',
            titleEn: 'Stock Level & Arrival',
            titleUr: 'اسٹاک اور آمد کا الرٹ',
            descEn: 'Produce stock levels and fresh lots ready for sale.',
            descUr: 'تازہ سبزیوں کا اسٹاک اور لاٹس فروخت کے لیے تیار ہیں۔',
            timeEn: 'Today',
            timeUr: 'آج',
            type: 'info',
            href: '/masters/items',
            unread: true,
        },
        {
            id: 'notif-2',
            titleEn: 'Expiry & Shelf Life Check',
            titleUr: 'ایکسپائری اور شیلف لائف چیک',
            descEn: 'Real-time lot timers tracking produce freshness.',
            descUr: 'سبزیوں کی تازگی اور شیلف لائف کا لائیو جائزہ لیں۔',
            timeEn: 'Live',
            timeUr: 'لائیو',
            type: 'warning',
            href: '/expiry-gifts',
            unread: true,
        },
        {
            id: 'notif-3',
            titleEn: 'Offline WAL Sync Protected',
            titleUr: 'آف لائن ڈیٹا محفوظ ہے',
            descEn: 'Local SQLite WAL storage is synchronized and protected.',
            descUr: 'مقامی SQLite ڈیٹا بیس محفوظ اور ہم آہنگ ہے۔',
            timeEn: 'Active',
            timeUr: 'فعال',
            type: 'success',
            href: '/backup',
            unread: false,
        },
    ]);

    const unreadCount = notifications.filter(n => n.unread).length;

    const markAllAsRead = () => {
        setNotifications(prev => prev.map(n => ({ ...n, unread: false })));
    };

    return (
        <Popover>
            <PopoverTrigger asChild>
                <Button
                    variant="ghost"
                    size="icon"
                    className="relative size-8 text-[#68736b] hover:text-[#1a211c] hover:bg-[#e2e8e2] rounded-lg cursor-pointer"
                    title={isUrdu ? 'اطلاعات' : 'Notifications'}
                >
                    <Icon name="Bell" className="size-4.5" />
                    {unreadCount > 0 && (
                        <span className="absolute top-1.5 end-1.5 size-2 rounded-full bg-[#b42318] ring-2 ring-white animate-pulse" />
                    )}
                </Button>
            </PopoverTrigger>
            <PopoverContent
                align="end"
                sideOffset={8}
                className="w-80 sm:w-96 p-0 rounded-xl border border-gray-200 bg-white shadow-xl overflow-hidden z-50"
            >
                {/* Header */}
                <div className="flex items-center justify-between px-4 py-3 bg-[#f8faf8] border-b border-gray-100">
                    <div className="flex items-center gap-2">
                        <span className="font-bold text-xs sm:text-sm text-[#111827]">
                            {isUrdu ? 'اطلاعات' : 'Notifications'}
                        </span>
                        {unreadCount > 0 && (
                            <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-emerald-100 text-emerald-800">
                                {unreadCount} {isUrdu ? 'نئی' : 'New'}
                            </span>
                        )}
                    </div>
                    {unreadCount > 0 && (
                        <button
                            type="button"
                            onClick={markAllAsRead}
                            className="text-[11px] font-medium text-emerald-700 hover:text-emerald-850 hover:underline cursor-pointer"
                        >
                            {isUrdu ? 'سب پڑھیں' : 'Mark all read'}
                        </button>
                    )}
                </div>

                {/* Notifications List */}
                <div className="divide-y divide-gray-100 max-h-80 overflow-y-auto">
                    {notifications.map((n) => (
                        <Link
                            key={n.id}
                            href={n.href}
                            className={`flex items-start gap-3 p-3.5 hover:bg-[#f6f9f6] transition-colors block text-start ${
                                n.unread ? 'bg-[#f0f7f1]/50' : 'bg-white'
                            }`}
                        >
                            <div className="mt-0.5 shrink-0">
                                {n.type === 'warning' && (
                                    <div className="size-7 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center border border-amber-200">
                                        <Icon name="Clock" className="size-3.5" weight="bold" />
                                    </div>
                                )}
                                {n.type === 'info' && (
                                    <div className="size-7 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center border border-blue-200">
                                        <Icon name="Package" className="size-3.5" weight="bold" />
                                    </div>
                                )}
                                {n.type === 'success' && (
                                    <div className="size-7 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center border border-emerald-200">
                                        <Icon name="CheckCircle" className="size-3.5" weight="bold" />
                                    </div>
                                )}
                            </div>
                            <div className="flex-1 min-w-0">
                                <div className="flex items-center justify-between gap-1 mb-0.5">
                                    <p className="text-xs font-bold text-[#111827] truncate">
                                        {isUrdu ? n.titleUr : n.titleEn}
                                    </p>
                                    <span className="text-[10px] text-gray-400 shrink-0 font-medium">
                                        {isUrdu ? n.timeUr : n.timeEn}
                                    </span>
                                </div>
                                <p className="text-[11px] text-gray-600 line-clamp-2 leading-relaxed">
                                    {isUrdu ? n.descUr : n.descEn}
                                </p>
                            </div>
                        </Link>
                    ))}
                </div>

                {/* Footer */}
                <div className="px-4 py-2.5 bg-[#f8faf8] border-t border-gray-100 text-center">
                    <span className="text-[11px] text-gray-500 font-medium">
                        {isUrdu ? 'تمام الرٹس اور سسٹم بر وقت ہیں' : 'All alerts and system services up to date'}
                    </span>
                </div>
            </PopoverContent>
        </Popover>
    );
}
