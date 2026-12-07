import { Component, computed, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';

type Platform = 'minecraft' | 'steam' | 'xbox' | 'hytale';

interface PlayerResponse {
  success?: boolean;
  message?: string;
  data?: { player?: { username?: string; id?: string; avatar?: string } };
}

interface RecentSearch {
  username: string;
  platform: Platform;
}

interface PlayerProfile {
  username: string;
  id: string;
  avatar?: string;
  platform: Platform;
}

@Component({
  imports: [FormsModule],
  selector: 'app-root',
  templateUrl: './app.html',
})
export class App {
  protected query = '';
  protected platform: Platform = 'minecraft';
  protected readonly filterPlatform = signal<Platform | 'all'>('all');
  protected readonly sortOrder = signal<'asc' | 'desc'>('asc');
  protected readonly platforms: { id: Platform; name: string }[] = [
    { id: 'minecraft', name: 'Minecraft' },
    { id: 'steam', name: 'Steam' },
    { id: 'xbox', name: 'Xbox' },
    { id: 'hytale', name: 'Hytale' },
  ];
  protected readonly players = signal<PlayerProfile[]>([]);
  protected readonly visiblePlayers = computed(() => {
    const filter = this.filterPlatform();
    const direction = this.sortOrder() === 'asc' ? 1 : -1;
    return this.players()
      .filter(profile => filter === 'all' || profile.platform === filter)
      .sort((a, b) => direction * a.username.localeCompare(b.username));
  });
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly recentSearches = signal<RecentSearch[]>(this.loadRecentSearches());

  private readonly recentSearchesKey = 'player-finder.recent-searches.v1';

  constructor(private readonly http: HttpClient) {}

  private loadRecentSearches(): RecentSearch[] {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem('player-finder.recent-searches.v1') || '[]');
      if (!Array.isArray(saved)) return [];
      return saved.filter((entry): entry is RecentSearch =>
        typeof entry?.username === 'string' &&
        ['minecraft', 'steam', 'xbox', 'hytale'].includes(entry.platform),
      ).slice(0, 5);
    } catch {
      return [];
    }
  }

  private saveRecentSearches(entries: RecentSearch[]): void {
    try {
      localStorage.setItem(this.recentSearchesKey, JSON.stringify(entries));
    } catch {
      // Search results still work when browser storage is unavailable.
    }
  }

  protected platformName(id: Platform): string {
    return this.platforms.find(item => item.id === id)?.name || id;
  }

  protected repeatSearch(entry: RecentSearch): void {
    this.query = entry.username;
    this.platform = entry.platform;
    void this.search();
  }

  protected clearRecentSearches(): void {
    this.recentSearches.set([]);
    this.saveRecentSearches([]);
  }

  protected async search(): Promise<void> {
    const name = this.query.trim();
    if (!name || this.loading()) return;

    this.loading.set(true);
    this.error.set('');
    try {
      const response = await firstValueFrom(
        this.http.get<PlayerResponse>(`https://playerdb.co/api/player/${this.platform}/${encodeURIComponent(name)}`),
      );
      const found = response.data?.player;
      if (!response.success || !found?.username) {
        throw new Error(response.message || 'No player found. Check the name and try again.');
      }
      const newProfile: PlayerProfile = {
        username: found.username,
        id: found.id || '',
        avatar: found.avatar,
        platform: this.platform,
      };
      const identity = (profile: PlayerProfile) => (profile.id || profile.username).toLowerCase();
      this.players.update(profiles => [
        newProfile,
        ...profiles.filter(profile => profile.platform !== newProfile.platform || identity(profile) !== identity(newProfile)),
      ]);
      this.recentSearches.update(entries => {
        const next = [
          { username: found.username!, platform: this.platform },
          ...entries.filter(entry => !(entry.platform === this.platform && entry.username.toLowerCase() === found.username!.toLowerCase())),
        ].slice(0, 5);
        this.saveRecentSearches(next);
        return next;
      });
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : 'Could not reach PlayerDB. Please try again.');
    } finally {
      this.loading.set(false);
    }
  }
}
