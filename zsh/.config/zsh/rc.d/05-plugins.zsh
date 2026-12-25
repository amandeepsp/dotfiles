##
# Plugins
#

# Add the plugins you want to use here.
# For more info on each plugin, visit its repo at github.com/<plugin>
# -a sets the variable's type to array.
local -a plugins=(
	zsh-users/zsh-autosuggestions            # Inline suggestions
	zsh-users/zsh-syntax-highlighting        # Command-line syntax highlighting
	zsh-users/zsh-history-substring-search   # History search with up/down arrows
	marlonrichert/zsh-autocomplete           # Real-time type-ahead completion
	marlonrichert/zsh-edit                   # Better keyboard shortcuts
	qoomon/zsh-lazyload                      # Load scripts on demand
	agkozak/zsh-z                            # Jump to frecent directories
)

# The Zsh Autocomplete plugin sends *a lot* of characters to your terminal.
# This is fine locally on modern machines, but if you're working through a slow
# ssh connection, you might want to add a slight delay before the
# autocompletion kicks in:
zstyle ':autocomplete:*' min-delay 0.5  # seconds
#
# If your connection is VERY slow, then you might want to disable
# autocompletion completely and use only tab completion instead:
#   zstyle ':autocomplete:*' async no

# Speed up the first startup by cloning all plugins in parallel.
# This won't clone plugins that we already have.
znap clone $plugins marlonrichert/zcolors

# Load each plugin, one at a time.
local p=
for p in $plugins; do
	znap source $p
done

# zcolors (colors for completions and Git) is a script that prints a theme, not a
# plugin. It's slow (it runs `git config --global` dozens of times), so cache its
# output. Regenerate only if the cache is missing or older than the script.
# Write to a temp file, then rename it, so that shells starting simultaneously
# never read a partial cache. To refresh by hand, delete the cache file.
() {
	local cache=$ZCACHEDIR/zcolors.zsh
	local script=$ZDATADIR/marlonrichert/zcolors/zcolors
	if [[ ! -s $cache || $script -nt $cache ]]; then
		$script >| $cache.$$ && mv -f $cache.$$ $cache
	fi
}
. $ZCACHEDIR/zcolors.zsh

