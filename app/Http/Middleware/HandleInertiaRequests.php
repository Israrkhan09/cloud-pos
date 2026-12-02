<?php

namespace App\Http\Middleware;

use App\Models\Currency;
use Illuminate\Foundation\Inspiring;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Inertia\Middleware;
use Tighten\Ziggy\Ziggy;

class HandleInertiaRequests extends Middleware
{
    /**
     * The root template that's loaded on the first page visit.
     *
     * @see https://inertiajs.com/server-side-setup#root-template
     *
     * @var string
     */
    protected $rootView = 'app';

    /**
     * Determines the current asset version.
     *
     * @see https://inertiajs.com/asset-versioning
     */
    public function version(Request $request): ?string
    {
        return parent::version($request);
    }

    /**
     * Define the props that are shared by default.
     *
     * @see https://inertiajs.com/shared-data
     *
     * @return array<string, mixed>
     */
    public function share(Request $request): array
    {
        // [$message, $author] = str(Inspiring::quotes()->random())->explode('-');

        return [
            ...parent::share($request),
            'name' => config('app.name'),
            'auth' => [
                'user' => $request->user(),
                'role' => $request->user()?->role ?? 'Admin',
                'permissions' => \App\Services\PermissionService::getAllowedFeaturesForUser($request->user()),
            ],
            'flash' => [
                'error' => fn () => $request->session()->get('error'),
                'success' => fn () => $request->session()->get('success'),
            ],
            'ziggy' => fn(): array => [
                ...Cache::remember('pos_ziggy_routes_v1_' . $request->getSchemeAndHttpHost(), 600, fn() => (new Ziggy)->toArray()),
                'location' => $request->url(),
            ],
            'business' => fn() => app(\App\Services\TenantContext::class)->getBusinessSummary(),
            'currencySymbol' => fn(): string => Cache::remember(
                'pos_currency_symbol_' . (app(\App\Services\TenantContext::class)->getBusinessId() ?: 'default'),
                600,
                fn() => Currency::where('is_current', true)->first()?->label ?? 'Rs'
            ),
            'locale' => fn(): string => $request->user()?->locale ?? session('locale', 'en'),
            'showLegacyPos' => config('jkc.show_legacy_pos', false),
            'jkcBranding' => config('jkc.company'),
            //'quote' => ['message' => trim($message), 'author' => trim($author)],
        ];
    }
}
