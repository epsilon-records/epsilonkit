import { defineFixture } from '@/component-fixtures/component-fixture'
import { ChatHome } from './ChatHome'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { CloneStep } from '../../sidebar/project-admission/dialog/AddRepoCloneStep'

export const firstRun = defineFixture({
  width: 900,
  render: () => (
    <div className="relative h-[550px]">
      <ChatHome />
    </div>
  )
})

export const addProject = defineFixture({
  width: 540,
  render: () => (
    <Dialog open>
      <DialogContent>
        <CloneStep
          cloneUrl="https://github.com/epsilon-records/epsilonkit.git"
          cloneDestination="/home/dev/projects"
          cloneError={null}
          cloneProgress={null}
          isCloning={false}
          onUrlChange={() => {}}
          onDestChange={() => {}}
          onPickDestination={() => {}}
          onClone={() => {}}
        />
      </DialogContent>
    </Dialog>
  )
})
