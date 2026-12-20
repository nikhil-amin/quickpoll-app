import { CfnOutput, Stack, type StackProps } from 'aws-cdk-lib';
import { CfnApp, CfnBranch } from 'aws-cdk-lib/aws-amplify';
import type { Construct } from 'constructs';

/** The Amplify branch that serves the live site. */
export const SITE_BRANCH = 'main';

/**
 * The Next.js site, built as static files (out/), on AWS Amplify Hosting. The app isn't connected to GitHub: deploy/deploy.sh
 * builds the site (locally or in GitHub Actions) and uploads it, so the API's address can be
 * built in, and the site and the API always go out together.
 */
export class SiteStack extends Stack {
  /** The site's amplifyapp.com address, like https://main.d1abc.amplifyapp.com */
  readonly defaultOrigin: string;

  constructor(scope: Construct, id: string, props?: StackProps) {
    super(scope, id, props);

    const app = new CfnApp(this, 'App', {
      name: 'quickpoll',
      description: 'QuickPoll website (Next.js static export)',
      platform: 'WEB',
      // next build writes one page per route (index.html, poll/index.html). Every poll's short link,
      // /poll/ABCD2345, is served by the one poll page, which reads the code from the address.
      // Amplify serves real files first and only uses these rules when no file matches.
      customRules: [
        { source: '/poll/<code>/', target: '/poll/index.html', status: '200' },
        { source: '/poll/<code>', target: '/poll/index.html', status: '200' },
        { source: '/<*>', target: '/404.html', status: '404' },
      ],
    });

    new CfnBranch(this, 'Branch', {
      appId: app.attrAppId,
      branchName: SITE_BRANCH,
      stage: 'PRODUCTION',
      enableAutoBuild: false,
    });

    this.defaultOrigin = `https://${SITE_BRANCH}.${app.attrDefaultDomain}`;

    new CfnOutput(this, 'AppId', { value: app.attrAppId });
    new CfnOutput(this, 'SiteUrl', { description: "The site's amplifyapp.com address.", value: this.defaultOrigin });
  }
}
