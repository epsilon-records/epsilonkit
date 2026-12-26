import { Callout } from '@/components/docs/prose'
import { OpenApiReference } from '@/components/docs/OpenApiReference'
import { loadOpenApiSpec, registeredApis, type RegisteredApi } from '@/lib/openapi-apis'

export function OpenApiSection({ apiId }: { apiId: RegisteredApi['id'] }) {
  const api = registeredApis.find((entry) => entry.id === apiId)
  if (!api) {
    throw new Error(`Unknown OpenAPI reference: ${apiId}`)
  }
  const spec = loadOpenApiSpec(api.id)
  if (spec === null) {
    return (
      <Callout title="Spec not published yet">
        The OpenAPI spec for the {api.name} has not landed in{' '}
        <code>{`docs/openapi/${api.id}.yaml`}</code> yet. This page renders the reference
        automatically once the spec file is added — no code change needed.
      </Callout>
    )
  }
  return <OpenApiReference content={spec} />
}
