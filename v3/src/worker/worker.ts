import { serve } from './host.ts'
import { jobs } from './jobs.ts'

// The page names the worker after its own build.
serve(self, jobs, self.name === BUILD)
