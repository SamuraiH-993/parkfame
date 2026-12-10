/// Set at build time:  flutter run --dart-define=API_URL=https://your-api.onrender.com
const String apiBaseUrl = String.fromEnvironment('API_URL', defaultValue: 'https://parkfame-api.onrender.com');

/// Supabase settings, injected at build time. The anon key is public by design (never use the service-role key here).
const String sbUrl = String.fromEnvironment('SB_URL');
const String sbAnonKey = String.fromEnvironment('SB_ANON_KEY');
