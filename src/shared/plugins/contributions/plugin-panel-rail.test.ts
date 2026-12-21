import { describe, expect, it } from 'vitest'
import { pluginPanelContributionSchema } from './plugin-panel-contribution'
import { PLUGIN_PANEL_RAIL_SINCE } from '../manifest/plugin-schema-field-docs'
import { PLUGIN_SCHEMA_NEWEST_SINCE } from '../installation/plugin-host-version'
import { satisfiesOrcaEngineRange } from '../manifest/plugin-manifest-engine-range'
import { parseHostPluginManifest, parsePluginManifest } from '../manifest/plugin-manifest'

const panel = { id: 'board', title: 'Board', icon: 'gauge', entry: 'dist/panel.html' }

function manifestWith(rail: unknown, orca = `>=${PLUGIN_PANEL_RAIL_SINCE}`) {
  return {
    manifestVersion: 2,
    execution: 'sandboxed-ui',
    id: 'board',
    name: 'Board',
    version: '1.0.0',
    engines: { orca },
    contributes: { panels: [{ ...panel, rail }] },
    capabilities: []
  }
}

describe('panel rail', () => {
  it('takes true or an object with an optional title and icon', () => {
    for (const rail of [true, {}, { title: 'Open board' }, { icon: 'rocket' }]) {
      expect(pluginPanelContributionSchema.safeParse({ ...panel, rail }).success).toBe(true)
    }
    expect(
      pluginPanelContributionSchema.safeParse({
        ...panel,
        rail: { icon: { path: 'M4 4h16v16H4z' } }
      }).success
    ).toBe(true)
  })

  it('refuses other shapes, unknown keys and unknown icons', () => {
    for (const rail of [
      false,
      'left',
      { title: '' },
      { label: 'Board' },
      { icon: 'not-an-icon' },
      { panel: 'other' }
    ]) {
      expect(pluginPanelContributionSchema.safeParse({ ...panel, rail }).success).toBe(false)
    }
  })

  it('raises the engine floor, which hosts do not enforce', () => {
    expect(parsePluginManifest(manifestWith(true))).toMatchObject({ ok: true })
    expect(parsePluginManifest(manifestWith(true, '>=1.4.246'))).toMatchObject({ ok: false })
    expect(parseHostPluginManifest(manifestWith(true, '>=1.4.246'))).toMatchObject({ ok: true })
  })

  it('is read by this build', () => {
    expect(
      satisfiesOrcaEngineRange(PLUGIN_SCHEMA_NEWEST_SINCE, `>=${PLUGIN_PANEL_RAIL_SINCE}`)
    ).toBe(true)
  })
})
