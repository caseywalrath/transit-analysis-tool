import { retryFeed } from '../feeds.ts'
import type { FeedLayer } from '../project/routes.ts'
import { store } from '../session.ts'
import { Notice } from './controls/Notice.tsx'
import { warnings } from './warnings.ts'

/** In place of what is in a feed, when something went wrong while reading it. */
export function FeedFailed({ layer }: { layer: FeedLayer }) {
  return <div className="c-section"><Notice kind="error" text={warnings.feedFailed} action={{ label: 'Retry', onClick: () => void retryFeed(store.get(), layer).catch(console.error) }} /></div>
}
