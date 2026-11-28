<?php

namespace App\Providers;

use Illuminate\Support\ServiceProvider;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\Facades\Http;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        // Configure SSL CA bundle for all outgoing HTTP/Guzzle requests
        $caCandidates = [
            env('SSL_CERT_FILE'),
            env('CURL_CA_BUNDLE'),
            base_path('php-win/cacert.pem'),
            base_path('cacert.pem'),
            dirname(PHP_BINARY) . '/cacert.pem',
        ];

        foreach ($caCandidates as $candidate) {
            if ($candidate && file_exists($candidate)) {
                Http::globalOptions([
                    'verify' => $candidate,
                ]);
                break;
            }
        }

        // Force HTTPS in production (required when behind Railway/Render proxy)
        if (config('app.env') === 'production') {
            URL::forceScheme('https');
        }
    }
}
