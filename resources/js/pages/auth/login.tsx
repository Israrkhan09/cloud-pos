import { Head, useForm } from '@inertiajs/react';
import { FormEventHandler, useState } from 'react';
import { useTranslation } from 'react-i18next';

import AppLogoIcon from '@/components/app/app-logo-icon';
import { LanguageToggle } from '@/components/app/language-toggle';
import InputError from '@/components/input-error';
import TextLink from '@/components/text-link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import Icon from '@/components/ui/icon';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

type LoginForm = {
    email: string;
    password: string;
    remember: boolean;
};

interface LoginProps {
    status?: string;
    canResetPassword: boolean;
}

export default function Login({ status, canResetPassword }: LoginProps) {
    const { t, i18n } = useTranslation();
    const isUrdu = i18n.language === 'ur';

    const { data, setData, post, processing, errors, reset } = useForm<Required<LoginForm>>({
        email: '',
        password: '',
        remember: false,
    });

    // Activation Modal State
    const [isActivateOpen, setIsActivateOpen] = useState(false);
    const [checkingStatus, setCheckingStatus] = useState(false);
    const [statusError, setStatusError] = useState<string | null>(null);
    const [accountInfo, setAccountInfo] = useState<{
        status: string;
        name?: string;
        role?: string;
        businessName?: string;
        businessId?: string;
        message?: string;
    } | null>(null);

    const {
        data: activateData,
        setData: setActivateData,
        post: postActivate,
        processing: activating,
        errors: activateErrors,
        reset: resetActivate,
    } = useForm({
        email: '',
        password: '',
        password_confirmation: '',
    });

    const submit: FormEventHandler = (e) => {
        e.preventDefault();
        post(route('login'), {
            onFinish: () => reset('password'),
        });
    };

    const handleOpenActivation = () => {
        if (data.email) {
            setActivateData('email', data.email);
        }
        setStatusError(null);
        setAccountInfo(null);
        setIsActivateOpen(true);
    };

    const checkInvitationStatus = async () => {
        if (!activateData.email) {
            setStatusError('Please enter your email address to check invitation.');
            return;
        }

        setCheckingStatus(true);
        setStatusError(null);
        setAccountInfo(null);

        try {
            const csrfToken = document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || '';
            const res = await fetch('/login/check-status', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Accept': 'application/json',
                    'X-CSRF-TOKEN': csrfToken,
                },
                body: JSON.stringify({ email: activateData.email }),
            });

            const result = await res.json();
            if (!res.ok) {
                setStatusError(result.message || 'Unable to connect to central server. Please verify your connection.');
                return;
            }

            if (!result.success && result.status !== 'PENDING_PASSWORD') {
                setStatusError(result.message || 'No invitation found for this email address.');
                return;
            }

            setAccountInfo(result);
        } catch {
            setStatusError('Network error connecting to central server. Please check your connection.');
        } finally {
            setCheckingStatus(false);
        }
    };

    const submitActivation: FormEventHandler = (e) => {
        e.preventDefault();
        postActivate(route('login.activate'), {
            onSuccess: () => {
                setIsActivateOpen(false);
                resetActivate();
            },
        });
    };

    return (
        <div className="relative h-screen w-screen overflow-hidden bg-[#0b1410] text-[#e5e7eb] font-sans select-none">
            <Head title={t('auth.login')} />

            {/* Top Header Bar: Left extreme corner Vegetable POS logo, Right extreme corner Urdu button */}
            <header className="pointer-events-none absolute inset-x-0 top-0 z-30 flex items-center justify-between px-5 py-4 sm:px-8">
                <div className="pointer-events-auto flex items-center gap-2.5">
                    <AppLogoIcon className="size-8 rounded-lg shadow-md" />
                    <span className="font-extrabold text-sm sm:text-base tracking-tight text-white drop-shadow-sm">
                        Vegetable POS
                    </span>
                </div>
                <div className="pointer-events-auto">
                    <LanguageToggle className="bg-white/10 hover:bg-white/20 text-white hover:text-white border-white/20 backdrop-blur-md rounded-lg shadow-sm" />
                </div>
            </header>

            {/* Full-Viewport Split Layout (Fits 100% single screen without scroll) */}
            <div className="grid h-screen w-full grid-cols-1 lg:grid-cols-[1.2fr_1fr]">
                {/* Left Hero Panel: Full-Height Fresh Vegetables Photo with Dark Overlay & White Text */}
                <section className="relative hidden lg:flex h-full w-full flex-col justify-end overflow-hidden bg-[#0f2a1c] p-12 xl:p-14">
                    <img
                        src="/images/fresh-vegetables.jpg"
                        alt="Fresh Mandi Vegetables"
                        className="absolute inset-0 h-full w-full object-cover opacity-45"
                    />
                    <div
                        className="absolute inset-0"
                        style={{
                            background:
                                'linear-gradient(to top, rgba(11,20,16,0.95) 10%, rgba(11,20,16,0.35) 60%, rgba(11,20,16,0.62) 100%)',
                        }}
                    />

                    <div className="relative z-10 text-white" style={{ textShadow: '0 2px 12px rgba(0,0,0,0.6)' }}>
                        <span className="inline-block px-3 py-1.5 rounded-full bg-[#4ade80]/20 border border-[#4ade80]/50 text-white text-[11px] font-semibold tracking-wider uppercase mb-3.5">
                            VEGETABLE POS
                        </span>
                        <h1 className={`text-4xl xl:text-[44px] font-bold leading-[1.15] text-white ${isUrdu ? 'font-nastaliq leading-relaxed' : ''}`}>
                            {isUrdu ? 'تازہ سبزی، بہترین حساب۔' : 'Taazi Sabzi, Behtareen Hisaab.'}
                        </h1>
                        <p className={`mt-3 text-white/95 max-w-[460px] text-base xl:text-[17px] leading-relaxed ${isUrdu ? 'font-urdu' : ''}`}>
                            {isUrdu
                                ? 'منڈی کا اسٹاک، ریٹس اور روز کی سیلز، سب کچھ ایک ہی جگہ پر۔ آسان اور محفوظ ڈیش بورڈ۔'
                                : 'Mandi ka stock, rates aur roz ki sales, sab kuch aik hi jagah par. Aasan aur mehfooz dashboard.'}
                        </p>
                        <div className="flex flex-wrap gap-2.5 mt-6">
                            <span className="px-3.5 py-2 rounded-[10px] bg-black/35 border border-white/25 text-xs xl:text-sm text-white backdrop-blur-xs">
                                {isUrdu ? 'اسٹاک کا حساب' : 'Stock ka hisaab'}
                            </span>
                            <span className="px-3.5 py-2 rounded-[10px] bg-black/35 border border-white/25 text-xs xl:text-sm text-white backdrop-blur-xs">
                                {isUrdu ? 'ریٹس پر کنٹرول' : 'Rates par control'}
                            </span>
                            <span className="px-3.5 py-2 rounded-[10px] bg-black/35 border border-white/25 text-xs xl:text-sm text-white backdrop-blur-xs">
                                {isUrdu ? 'روز کی سیٹلمنٹ' : 'Roz ki settlement'}
                            </span>
                        </div>
                    </div>
                </section>

                {/* Right Login Panel: Dark Green Background with Subtle Green Radial Glow + Glass Card */}
                <section
                    className="relative flex h-full w-full items-center justify-center px-6 py-12"
                    style={{
                        background:
                            'radial-gradient(circle at 80% 20%, rgba(34,197,94,0.16), transparent 52%), #0b1410',
                    }}
                >
                    <div className="w-full max-w-[390px] rounded-[22px] bg-white/[0.04] border border-white/10 backdrop-blur-xl shadow-[0_30px_60px_rgba(0,0,0,0.45)] px-7 py-7 sm:px-8 sm:py-8">
                        {/* Green V Brand Mark */}
                        <div className="mb-4 flex items-center gap-3">
                            <div className="grid size-12 place-items-center rounded-[14px] bg-gradient-to-br from-[#22c55e] to-[#15803d] text-white font-extrabold text-2xl shadow-lg shadow-green-500/20">
                                V
                            </div>
                        </div>

                        {/* Title & Subtitle */}
                        <h2 className={`text-2xl font-bold text-white tracking-tight ${isUrdu ? 'font-nastaliq text-2xl' : ''}`}>
                            {t('auth.login')}
                        </h2>
                        <p className="mt-1 mb-5 text-xs text-gray-400">
                            {t('auth.welcome_subtitle')}
                        </p>

                        {/* Login Form */}
                        <form className="flex flex-col gap-3.5" onSubmit={submit}>
                            <div className="grid gap-3.5">
                                <div className="grid gap-1.5">
                                    <Label htmlFor="email" className="text-xs font-medium text-gray-300">
                                        {t('auth.email')}
                                    </Label>
                                    <Input
                                        id="email"
                                        type="email"
                                        required
                                        autoFocus
                                        tabIndex={1}
                                        autoComplete="email"
                                        value={data.email}
                                        onChange={(e) => setData('email', e.target.value)}
                                        placeholder="user@example.com"
                                        className="text-start h-10 rounded-xl bg-black/35 border border-white/15 px-3.5 text-sm text-white placeholder:text-gray-500 focus-visible:border-[#22c55e] focus-visible:ring-4 focus-visible:ring-[#22c55e]/20 transition-all"
                                    />
                                    <InputError message={errors.email} className="text-red-400" />
                                </div>

                                <div className="grid gap-1.5">
                                    <Label htmlFor="password" className="text-xs font-medium text-gray-300">
                                        {t('auth.password')}
                                    </Label>
                                    <Input
                                        id="password"
                                        type="password"
                                        required
                                        tabIndex={2}
                                        autoComplete="current-password"
                                        value={data.password}
                                        onChange={(e) => setData('password', e.target.value)}
                                        placeholder="********"
                                        className="text-start h-10 rounded-xl bg-black/35 border border-white/15 px-3.5 text-sm text-white placeholder:text-gray-500 focus-visible:border-[#22c55e] focus-visible:ring-4 focus-visible:ring-[#22c55e]/20 transition-all"
                                    />
                                    <InputError message={errors.password} className="text-red-400" />
                                </div>

                                <div className="flex items-center justify-between pt-0.5">
                                    <div className="flex items-center gap-2">
                                        <Checkbox
                                            id="remember"
                                            name="remember"
                                            checked={data.remember}
                                            onClick={() => setData('remember', !data.remember)}
                                            tabIndex={3}
                                            className="border-white/30 bg-white/90 data-[state=checked]:bg-[#22c55e] data-[state=checked]:border-[#22c55e] data-[state=checked]:text-[#052e16]"
                                        />
                                        <Label htmlFor="remember" className="cursor-pointer text-xs text-gray-400 hover:text-gray-200 transition-colors">
                                            {t('auth.remember_me')}
                                        </Label>
                                    </div>
                                    {canResetPassword && (
                                        <TextLink
                                            href={route('password.request')}
                                            className="text-xs text-[#4ade80] hover:text-[#86efac] decoration-[#4ade80]/60 underline-offset-4"
                                            tabIndex={5}
                                        >
                                            {t('auth.forgot_password')}
                                        </TextLink>
                                    )}
                                </div>

                                <Button
                                    type="submit"
                                    className="mt-1 h-10 w-full cursor-pointer rounded-xl border-0 bg-gradient-to-br from-[#22c55e] to-[#16a34a] text-sm font-bold text-[#052e16] hover:brightness-110 hover:-translate-y-[1px] transition-all shadow-lg shadow-[#22c55e]/15"
                                    tabIndex={4}
                                    disabled={processing}
                                >
                                    {processing && <Icon name="Spinner" className="h-4 w-4 animate-spin me-2" />}
                                    {t('auth.login')}
                                </Button>
                            </div>
                        </form>

                        {/* CLOUD STAFF Divider */}
                        <div className="relative my-4 flex items-center justify-center">
                            <div className="w-full border-t border-white/10" />
                            <span className="shrink-0 px-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-gray-500">
                                CLOUD STAFF
                            </span>
                            <div className="w-full border-t border-white/10" />
                        </div>

                        {/* First-Time Employee Activation Button */}
                        <Button
                            type="button"
                            variant="outline"
                            className="h-10 w-full cursor-pointer rounded-xl border border-dashed border-[#22c55e]/45 bg-[#22c55e]/[0.08] text-xs font-semibold text-[#86efac] hover:bg-[#22c55e]/15 hover:text-[#bbf7d0] hover:border-[#22c55e]/70 transition-all"
                            onClick={handleOpenActivation}
                        >
                            <Icon name="UserCheck" className="h-4 w-4 me-2 text-[#4ade80]" />
                            First-Time Employee Activation
                        </Button>

                        {status && (
                            <div className="mt-3 text-center text-xs font-medium text-[#4ade80]">
                                {status}
                            </div>
                        )}
                    </div>
                </section>
            </div>

            {/* Activation Dialog Modal (Functionality 100% Preserved) */}
            <Dialog open={isActivateOpen} onOpenChange={setIsActivateOpen}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle className="text-base font-semibold flex items-center gap-2">
                            <Icon name="ShieldCheck" className="h-5 w-5 text-emerald-600" />
                            Employee Station Activation
                        </DialogTitle>
                        <DialogDescription className="text-xs">
                            Activate your invited staff account and set your password to begin working on this station.
                        </DialogDescription>
                    </DialogHeader>

                    {/* Step 1: Email Lookup */}
                    <div className="grid gap-3 py-1">
                        <div className="grid gap-1.5">
                            <Label htmlFor="activate_email" className="text-xs font-medium">Invited Email Address</Label>
                            <div className="flex gap-2">
                                <Input
                                    id="activate_email"
                                    type="email"
                                    required
                                    value={activateData.email}
                                    onChange={(e) => setActivateData('email', e.target.value)}
                                    placeholder="yourname@gmail.com"
                                    className="h-9 text-xs"
                                    disabled={checkingStatus || activating || accountInfo?.status === 'PENDING_PASSWORD'}
                                />
                                {accountInfo?.status !== 'PENDING_PASSWORD' && (
                                    <Button
                                        type="button"
                                        size="sm"
                                        className="h-9 text-xs px-3 font-medium whitespace-nowrap cursor-pointer"
                                        onClick={checkInvitationStatus}
                                        disabled={checkingStatus || !activateData.email}
                                    >
                                        {checkingStatus ? (
                                            <Icon name="Spinner" className="h-3.5 w-3.5 animate-spin" />
                                        ) : (
                                            'Verify'
                                        )}
                                    </Button>
                                )}
                            </div>
                            <InputError message={activateErrors.email} />
                        </div>

                        {/* Error message */}
                        {statusError && (
                            <div className="rounded-md bg-red-50 p-2.5 text-xs text-red-700 border border-red-200">
                                {statusError}
                            </div>
                        )}

                        {/* Already Active notification */}
                        {accountInfo && accountInfo.status === 'LOCAL_ACTIVE' && (
                            <div className="rounded-md bg-blue-50 p-3 text-xs text-blue-800 border border-blue-200 space-y-1">
                                <div className="font-semibold flex items-center gap-1.5">
                                    <Icon name="CheckCircle" className="h-4 w-4 text-blue-600" />
                                    Station Account Active
                                </div>
                                <p>This account is already active on this station for <strong>{accountInfo.name}</strong>. Please sign in using your existing password in the login form.</p>
                            </div>
                        )}

                        {/* Suspended notification */}
                        {accountInfo && accountInfo.status === 'SUSPENDED' && (
                            <div className="rounded-md bg-red-50 p-3 text-xs text-red-800 border border-red-200">
                                <div className="font-semibold flex items-center gap-1.5">
                                    <Icon name="WarningCircle" className="h-4 w-4 text-red-600" />
                                    Account Deactivated
                                </div>
                                <p className="mt-1">{accountInfo.message || 'Your account has been deactivated. Please contact your administrator.'}</p>
                            </div>
                        )}

                        {/* Step 2: Password Creation when PENDING_PASSWORD */}
                        {accountInfo && accountInfo.status === 'PENDING_PASSWORD' && (
                            <form onSubmit={submitActivation} className="grid gap-3 pt-2 border-t">
                                <div className="rounded-md bg-emerald-50 p-3 border border-emerald-200 space-y-1.5 text-xs">
                                    <div className="flex items-center justify-between">
                                        <span className="font-semibold text-emerald-900">{accountInfo.name}</span>
                                        <Badge variant="outline" className="border-emerald-500 text-emerald-800 bg-white">
                                            {accountInfo.role}
                                        </Badge>
                                    </div>
                                    <div className="text-emerald-700">
                                        Business: <span className="font-medium">{accountInfo.businessName || 'Sabzi Mandi'}</span>
                                    </div>
                                    <p className="text-[11px] text-emerald-600">
                                        Invitation verified! Set your password to complete activation and sign in immediately.
                                    </p>
                                </div>

                                <div className="grid gap-1.5">
                                    <Label htmlFor="activate_password" className="text-xs font-medium">Create Password (min. 6 characters)</Label>
                                    <Input
                                        id="activate_password"
                                        type="password"
                                        required
                                        minLength={6}
                                        value={activateData.password}
                                        onChange={(e) => setActivateData('password', e.target.value)}
                                        placeholder="••••••••"
                                        className="h-9 text-xs"
                                        autoFocus
                                    />
                                    <InputError message={activateErrors.password} />
                                </div>

                                <div className="grid gap-1.5">
                                    <Label htmlFor="activate_password_confirmation" className="text-xs font-medium">Confirm Password</Label>
                                    <Input
                                        id="activate_password_confirmation"
                                        type="password"
                                        required
                                        minLength={6}
                                        value={activateData.password_confirmation}
                                        onChange={(e) => setActivateData('password_confirmation', e.target.value)}
                                        placeholder="••••••••"
                                        className="h-9 text-xs"
                                    />
                                </div>

                                <DialogFooter className="pt-2">
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={() => {
                                            setAccountInfo(null);
                                            resetActivate();
                                        }}
                                        disabled={activating}
                                        className="text-xs"
                                    >
                                        Change Email
                                    </Button>
                                    <Button
                                        type="submit"
                                        size="sm"
                                        disabled={activating || !activateData.password || activateData.password.length < 6}
                                        className="text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                                    >
                                        {activating && <Icon name="Spinner" className="h-3.5 w-3.5 animate-spin me-1.5" />}
                                        Activate Station & Sign In
                                    </Button>
                                </DialogFooter>
                            </form>
                        )}
                    </div>
                </DialogContent>
            </Dialog>
        </div>
    );
}
