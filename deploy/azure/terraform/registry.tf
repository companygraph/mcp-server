# Every merge pushes an image to the bootstrap's registry and nothing took one away: 162 manifests
# and 2.8 GB in mcp.azure.companygraph.io's a month after it was made (2026-12-07). A retention
# policy is Premium's alone and the registry is Basic, so a task of the registry's own purges it
# every night, in every repository, the chat's included.
#
# What it keeps: the ten newest tags of each repository and every tag younger than seven days. An
# image is an index whose image and attestation are untagged manifests of their own, and acr purge
# deletes an untagged manifest only when no index refers to it, so a kept tag keeps its parts. A
# dry run against that registry with no age would have deleted 34 tags and 82 manifests, none of
# them one of the 60 digests of the ten newest tags and their parts (2026-12-07).
locals {
  registry_purge = <<-YAML
    version: v1.1.0
    steps:
      - cmd: acr purge --filter '.*:.*' --ago 7d --keep 10 --untagged
        disableWorkingDirectoryOverride: true
        timeout: 3600
  YAML
}

resource "azurerm_container_registry_task" "purge" {
  name                  = "purge"
  container_registry_id = data.azurerm_container_registry.this.id

  platform {
    os = "Linux"
  }

  encoded_step {
    task_content = base64encode(local.registry_purge)
  }

  timer_trigger {
    name     = "nightly"
    schedule = "0 3 * * *"
  }
}
