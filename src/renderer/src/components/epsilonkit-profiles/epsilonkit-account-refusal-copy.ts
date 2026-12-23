// @protected-copy scope=file
import type { Translate } from '@/i18n/use-translate'
import { HOST_COPY } from '../../../../shared/host-copy/host-copy'

/** An EpsilonKit account sign-in failure in the UI language; null for any other code or a
 *  message missing its parameters, so the caller shows the host's English. */
export function epsilonkitAccountRefusalText(
  code: string,
  t: Translate,
  params?: Record<string, string>
): string | null {
  switch (code) {
    case 'epsilonkitAccountCertificateFailed':
      return typeof params?.code === 'string'
        ? t(
            'hostCopy.epsilonkitAccountCertificateFailed',
            HOST_COPY.epsilonkitAccountCertificateFailed,
            {
              code: params.code
            }
          )
        : null
    case 'epsilonkitAccountOrgPolicyInvalid':
      return typeof params?.error === 'string'
        ? t(
            'hostCopy.epsilonkitAccountOrgPolicyInvalid',
            HOST_COPY.epsilonkitAccountOrgPolicyInvalid,
            {
              error: params.error
            }
          )
        : null
    case 'epsilonkitAccountOrgNotApproved':
      return t(
        'hostCopy.epsilonkitAccountOrgNotApproved',
        HOST_COPY.epsilonkitAccountOrgNotApproved
      )
    default:
      return null
  }
}
