//go:build !consoleembed

// SPDX-License-Identifier: AGPL-3.0-or-later

package portalui

import "io/fs"

func GetStaticAssets() fs.FS {
	return nil
}
