PACKAGE := $(shell node -e "x=`cat package.json`; console.log(x.name)")
VERSION := $(shell node -e "x=`cat assets/manifest.json`; console.log(x.version)")
COMMIT := $(shell git rev-parse --short HEAD)
# The sources live in a subdirectory (source/) of the git repository.
REPO_ROOT := $(shell git rev-parse --show-toplevel)
SRC_SUBDIR := $(shell git rev-parse --show-prefix)
DEV_TAG := $(if $(shell git tag --points-at=HEAD),,-dev)
DIRTY_TAG := $(if $(shell git status --porcelain),-dirty,)
FULL_VERSION := $(VERSION)$(DEV_TAG)-$(COMMIT)$(DIRTY_TAG)

ifeq ($(VERSION),)
$(error Unable to determine the current version number)
endif

ifeq ($(COMMIT),)
$(error Unable to determine the HEAD commit)
endif

RELEASE_DIR = releases

SRCPKG_DIR = $(PACKAGE)-src-$(FULL_VERSION)
SRC_PKG = $(RELEASE_DIR)/$(SRCPKG_DIR).tar.gz
DIST_PKG = $(RELEASE_DIR)/$(PACKAGE)-$(FULL_VERSION).zip

# Primary (user-facing) targets.

# The default target.  This is unrolled so that the things that are most likely
# to fail and are fastest to fail, fail first, and so that style issues can be
# automatically fixed.
debug:
	$(MAKE) check-types
	$(MAKE) build-dbg
	$(MAKE) check-tests
	$(MAKE) check-style || ( $(MAKE) fix-style && $(MAKE) debug )
	$(MAKE) check-i18n
.PHONY: debug

check: check-types check-tests check-style check-i18n
.PHONY: check

check-types: node_modules
	./node_modules/.bin/vue-tsc --noEmit
.PHONY: check-types

check-tests: node_modules
	./node_modules/.bin/c8 ./node_modules/.bin/mocha
.PHONY: check-tests

check-style: node_modules
	./node_modules/.bin/prettier --ignore-path .gitignore --check .
.PHONY: check-style

check-i18n: node_modules check-i18n.js
	node check-i18n.js
.PHONY: check-i18n

fix-style: node_modules
	./node_modules/.bin/prettier --ignore-path .gitignore --write .
.PHONY: fix-style

rel:
	$(MAKE) distclean release-tag
	$(MAKE) rel-inner
.PHONY: rel

# rel-inner is separate from rel since the version-number variables at the top
# of this file will change after the release tag is created.
rel-inner:
	$(MAKE) pkg-webext pkg-source
	$(MAKE) -C $(RELEASE_DIR)/$(SRCPKG_DIR)/$(SRC_SUBDIR) release-tag pkg-webext pkg-source
	@if [ ! -z "$$(diff -Nru dist $(RELEASE_DIR)/$(SRCPKG_DIR)/$(SRC_SUBDIR)dist)" ]; then \
		diff -Nru dist $(RELEASE_DIR)/$(SRCPKG_DIR)/$(SRC_SUBDIR)dist; \
		echo "!!!" >&2; \
		echo "!!! Build did not reproduce correctly; check diff output above" >&2; \
		echo "!!!" >&2; \
		exit 1; \
	fi
	rm -rf $(RELEASE_DIR)/$(SRCPKG_DIR)
	@echo ""
	@echo "Ready for release $(VERSION)!"
	@echo
	@echo "Git tag:         v$(VERSION)"
	@echo "Release package: $(DIST_PKG)"
	@echo "Source package:  $(SRC_PKG)"
	@echo
	@echo "If everything looks good, run \"git push && git push --tags\", and"
	@echo "upload to the Chrome Web Store."
	@echo ""
.PHONY: rel-inner

# My version of `npm update`, since `npm update` seems to leave stale stuff
# lying around in package-lock.json. :/
up:
	rm -rf package-lock.json node_modules
	npm install
	touch node_modules
	$(MAKE)
.PHONY: up


##
## Intermediate targets.
##

## Packaging and Release

pkg-webext: clean-working-tree build-rel
	mkdir -p $(RELEASE_DIR)
	cd dist && zip -9rvo ../$(DIST_PKG) `find . -type f`
.PHONY: pkg-webext

pkg-source: clean-working-tree
	mkdir -p $(RELEASE_DIR)
	rm -rf $(RELEASE_DIR)/$(SRCPKG_DIR) $(SRC_PKG)
	git clone -b v$(VERSION) $(REPO_ROOT) $(RELEASE_DIR)/$(SRCPKG_DIR)
	git -C $(RELEASE_DIR)/$(SRCPKG_DIR) fetch -f origin
	git -C $(RELEASE_DIR)/$(SRCPKG_DIR) gc --aggressive
	if [ ! -z "$(find $(RELEASE_DIR)/$(SRCPKG_DIR) -type l)" ]; then \
		echo "!!!" >&2; \
		echo "!!! The source package contains symlinks, which is not allowed." >&2; \
		echo "!!!" >&2; \
		exit 1; \
	fi
	tar -C $(RELEASE_DIR) -czf $(SRC_PKG) $(SRCPKG_DIR)
.PHONY: pkg-source

release-tag: clean-working-tree
	[ `git name-rev --tags --name-only HEAD` = "v$(VERSION)" ] || \
	    git tag v$(VERSION) HEAD
.PHONY: release-tag
.NOTPARALLEL: release-tag

clean-working-tree:
	@if [ ! -z "$$(git status --porcelain)" ]; then \
		git diff; \
		git status; \
		echo "!!! The working tree must be clean." >&2; \
		exit 1; \
	fi
.PHONY: clean-working-tree
.NOTPARALLEL: clean-working-tree


## Build
##
## The result in dist/ is an unpacked Chrome (MV3) extension, which can be
## loaded via chrome://extensions -> "Load unpacked".

BUILD_DIR = build
BUILD_UNPACKED = $(PACKAGE)-chrome
BUILD_ZIP = $(PACKAGE)-chrome-$(VERSION).zip

# Ready-to-install release build (doesn't need a clean tree or git tags, unlike
# `make rel`):
#   build/tab-stash-chrome/              unpacked, for "Load unpacked"
#   build/tab-stash-chrome-X.Y.Z.zip     packed, e.g. for the Chrome Web Store
#
# The extension ID is pinned by the "key" (public key) in the manifest, so it
# doesn't depend on where the unpacked directory lives.  Its name still
# doesn't include the version, so that after rebuilding you can just click
# "Reload" in chrome://extensions.
build: build-rel
	mkdir -p $(BUILD_DIR)
	rm -rf "$(BUILD_DIR)/$(BUILD_UNPACKED)" "$(BUILD_DIR)/$(BUILD_ZIP)"
	cp -R dist "$(BUILD_DIR)/$(BUILD_UNPACKED)"
	cd dist && zip -9rq "../$(BUILD_DIR)/$(BUILD_ZIP)" . -x '*.DS_Store'
	@echo
	@echo "Unpacked extension: $(BUILD_DIR)/$(BUILD_UNPACKED)/"
	@echo "Packed extension:   $(BUILD_DIR)/$(BUILD_ZIP)"
.PHONY: build

build-dbg: node_modules icons dist/tab-stash.css
	NODE_ENV=development ./node_modules/.bin/vite build -c vite.config.html.ts -m development
	NODE_ENV=development ./node_modules/.bin/vite build -c vite.config.lib.ts -m development
	./node_modules/.bin/copyfiles -u 1 'assets/**/*' dist
.PHONY: build-dbg

build-rel:
	$(MAKE) clean
	$(MAKE) node_modules icons dist/tab-stash.css
	$(MAKE) check
	NODE_ENV=production ./node_modules/.bin/vite build -c vite.config.html.ts -m production
	NODE_ENV=production ./node_modules/.bin/vite build -c vite.config.lib.ts -m production
	./node_modules/.bin/copyfiles -u 1 'assets/**/*' dist
.PHONY: build-rel

node_modules: package-lock.json package.json
	npm clean-install
	touch node_modules

dist/tab-stash.css: node_modules $(wildcard styles/*.less) $(wildcard styles/*/*.less)
	@mkdir -p dist
	./node_modules/.bin/lessc --math=strict styles/index.less dist/tab-stash.css

## Build Icons

DARK_ICONS = $(patsubst icons/%,dist/icons/dark/%,$(wildcard icons/*.svg))
LIGHT_ICONS = $(patsubst icons/%,dist/icons/light/%,$(wildcard icons/*.svg))
LOGO_ICONS = dist/icons/logo.svg \
  dist/icons/stash-one.svg \
	dist/icons/warning.svg \
	$(foreach size,16 32 48 64 96 128,dist/icons/logo-$(size).png)
# Toolbar icons for Chrome's dark and light modes, in the colors Chrome uses for
# its own toolbar icons.  Chrome has no "theme_icons", so the service worker
# switches between them (see src/color-scheme/index.ts).
ACTION_ICONS = \
	$(foreach theme,dark light,$(foreach size,16 32,dist/icons/action-$(theme)-$(size).png))

icons: $(DARK_ICONS) $(LIGHT_ICONS) $(LOGO_ICONS) $(ACTION_ICONS)
.PHONY: icons

dist/icons/action-dark-%.png: icons/logo.svg render-icon.js node_modules
	@mkdir -p $(dir $@)
	node render-icon.js "$<" "$@" $* c7c7c7

dist/icons/action-light-%.png: icons/logo.svg render-icon.js node_modules
	@mkdir -p $(dir $@)
	node render-icon.js "$<" "$@" $* 474747

dist/icons/dark/%.svg: icons/%.svg
	@mkdir -p $(dir $@)
	sed 's%style="[^"]*"%style="fill:#fbfbfe"%g' <$< >$@

dist/icons/%.svg: icons/%.svg
	@mkdir -p $(dir $@)
	node process-icon.js $< >$@

dist/icons/light/%.svg: icons/%.svg
	@mkdir -p $(dir $@)
	sed 's%style="[^"]*"%style="fill:#222426"%g' <$< >$@

%-16.png: %.svg node_modules
	node render-icon.js "$<" "$@" 16
%-32.png: %.svg node_modules
	node render-icon.js "$<" "$@" 32
%-48.png: %.svg node_modules
	node render-icon.js "$<" "$@" 48
%-64.png: %.svg node_modules
	node render-icon.js "$<" "$@" 64
%-96.png: %.svg node_modules
	node render-icon.js "$<" "$@" 96
%-128.png: %.svg node_modules
	node render-icon.js "$<" "$@" 128


## Cleanup

distclean: clean
	rm -rf node_modules \
		$(RELEASE_DIR)/$(SRCPKG_DIR) $(SRC_PKG) $(DIST_PKG) \
		releases/*-dirty* releases/*-dev* $(BUILD_DIR)
.PHONY: distclean

clean:
	rm -rf build.test dist coverage
.PHONY: clean
