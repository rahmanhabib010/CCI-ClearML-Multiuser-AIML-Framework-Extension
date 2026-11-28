import {Component, inject, OnInit, signal} from '@angular/core';
import {selectCurrentUser} from '@common/core/reducers/users-reducer';
import {Store} from '@ngrx/store';
import {ApiAuthService} from '~/business-logic/api-services/auth.service';

type CredentialTab = 'python' | 'jupyter';
interface PersonalCredential {access_key: string; secret_key: string; label: string}
interface CredentialSummary {access_key: string; label: string; last_used: string | null}

@Component({
  selector: 'sm-workspace-configuration',
  templateUrl: './workspace-configuration.component.html',
  styleUrls: ['./workspace-configuration.component.scss'],
  standalone: false
})
export class WorkspaceConfigurationComponent implements OnInit {
  private store = inject(Store);
  private authApi = inject(ApiAuthService);
  protected currentUser = this.store.selectSignal(selectCurrentUser);
  protected canManageApiCredentials = signal(false);
  protected eligible = signal(false);
  protected existingCredentials = signal(false);
  protected requesting = signal(false);
  protected requestError = signal('');
  protected shownCredentials = signal<PersonalCredential | null>(null);
  protected showingExisting = signal(false);
  protected showingKey = signal('');
  protected selectedTab = signal<CredentialTab>('python');
  protected myCredentials = signal<CredentialSummary[]>([]);
  protected revokingKey = signal('');

  ngOnInit(): void {
    this.authApi.authCredentialAdminStatus().subscribe({
      next: result => this.canManageApiCredentials.set(result?.can_manage_credentials === true),
      error: () => this.canManageApiCredentials.set(false)
    });
    this.authApi.authSelfServiceCredentialStatus().subscribe({
      next: result => {
        this.eligible.set(result?.eligible === true);
        this.existingCredentials.set(result?.has_credentials === true);
        if (result?.eligible === true) { this.loadMyCredentials(); }
      },
      error: () => this.eligible.set(false)
    });
  }

  protected requestMyCredentials(): void {
    if (!this.eligible() || this.requesting() || this.existingCredentials()) {return;}
    this.requesting.set(true);
    this.requestError.set('');
    this.authApi.authRequestMyCredentials().subscribe({
      next: result => {
        this.requesting.set(false);
        if (!result?.credentials?.access_key || !result?.credentials?.secret_key) {
          this.requestError.set('The server did not return both credential values.');
          return;
        }
        this.showingExisting.set(false);
        this.shownCredentials.set(result.credentials);
        this.existingCredentials.set(true);
        this.loadMyCredentials();
        this.selectedTab.set('python');
      },
      error: () => {
        this.requesting.set(false);
        this.requestError.set('Unable to issue credentials. If you already have credentials, contact the administrator.');
      }
    });
  }

  protected loadMyCredentials(): void {
    if (!this.eligible()) {return;}
    this.authApi.authMyCredentials().subscribe({
      next: result => {
        const credentials = result?.credentials || [];
        this.myCredentials.set(credentials);
        this.existingCredentials.set(credentials.length > 0);
      },
      error: () => this.requestError.set('Unable to load your API credential list.')
    });
  }

  protected showMyCredential(accessKey: string): void {
    if (!this.eligible() || this.showingKey() || !accessKey) {return;}
    this.showingKey.set(accessKey);
    this.requestError.set('');
    this.authApi.authShowMyCredentials(accessKey).subscribe({
      next: result => {
        this.showingKey.set('');
        if (!result?.credentials?.access_key || !result?.credentials?.secret_key) {
          this.requestError.set('Could not retrieve the credential configuration.');
          return;
        }
        this.showingExisting.set(true);
        this.selectedTab.set('python');
        this.shownCredentials.set(result.credentials);
      },
      error: () => {
        this.showingKey.set('');
        this.requestError.set('Unable to show your API credentials.');
      }
    });
  }

  protected revokeMyCredential(accessKey: string): void {
    if (!this.eligible() || this.revokingKey() || !accessKey) {return;}
    if (!window.confirm('Revoke this API key? Applications using it will immediately lose access.')) {return;}
    this.revokingKey.set(accessKey);
    this.requestError.set('');
    this.authApi.authRevokeMyCredentials(accessKey).subscribe({
      next: () => {
        this.revokingKey.set('');
        if (this.shownCredentials()?.access_key === accessKey) { this.closeCredentialDialog(); }
        this.loadMyCredentials();
      },
      error: () => {
        this.revokingKey.set('');
        this.requestError.set('Unable to revoke your API key.');
      }
    });
  }

  protected setTab(tab: CredentialTab): void { this.selectedTab.set(tab); }

  protected configurationText(): string {
    const c = this.shownCredentials();
    if (!c) { return ''; }
    const host = 'https://clearml.ccixgtestbed.org';
    if (this.selectedTab() === 'python') {
      return `api {\n  web_server: ${host}/\n  api_server: ${host}/api\n  files_server: ${host}/files\n  credentials {\n    "access_key" = "${c.access_key}"\n    "secret_key" = "${c.secret_key}"\n  }\n}`;
    }
    return `%env CLEARML_WEB_HOST="${host}/"\n%env CLEARML_API_HOST="${host}/api"\n%env CLEARML_FILES_HOST="${host}/files"\n%env CLEARML_API_ACCESS_KEY="${c.access_key}"\n%env CLEARML_API_SECRET_KEY="${c.secret_key}"`;
  }

  protected async copyConfiguration(): Promise<void> {
    if (!this.shownCredentials()) {return;}
    try {
      await navigator.clipboard.writeText(this.configurationText());
    } catch {
      this.requestError.set('Clipboard permission denied. Select and copy the configuration manually.');
    }
  }

  protected closeCredentialDialog(): void {
    this.shownCredentials.set(null); // Discard secret from component state after display.
    this.showingExisting.set(false);
    this.requestError.set('');
  }
}
