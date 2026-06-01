#!/bin/bash

# Claude Code Hook: Auto-format files with Prettier.
# Runs after Edit, MultiEdit, or Write tool usage (PostToolUse hook).
# No-op (exit 0) whenever prettier is missing or the file type is unsupported,
# so it never blocks a tool call.

# Read JSON input from stdin
input=$(cat)

# Extract file_path from the JSON input.
# Handle different tool types (Edit, MultiEdit, Write).
file_path=""
if echo "$input" | jq -e '.tool_input.file_path' > /dev/null 2>&1; then
    file_path=$(echo "$input" | jq -r '.tool_input.file_path')
elif echo "$input" | jq -e '.file_path' > /dev/null 2>&1; then
    file_path=$(echo "$input" | jq -r '.file_path')
elif echo "$input" | jq -e '.args.file_path' > /dev/null 2>&1; then
    file_path=$(echo "$input" | jq -r '.args.file_path')
elif echo "$input" | jq -e '.parameters.file_path' > /dev/null 2>&1; then
    file_path=$(echo "$input" | jq -r '.parameters.file_path')
elif echo "$input" | jq -e '.edits[0].file_path' > /dev/null 2>&1; then
    file_path=$(echo "$input" | jq -r '.edits[0].file_path')
fi

# Exit if no file path found
if [ -z "$file_path" ] || [ "$file_path" = "null" ]; then
    exit 0
fi

# Exit if file doesn't exist
if [ ! -f "$file_path" ]; then
    exit 0
fi

# Get file extension
extension="${file_path##*.}"
filename=$(basename "$file_path")

# Check if file extension is supported by Prettier
case "$extension" in
    js|jsx|ts|tsx|mjs|cjs|es6|es|vue|svelte)
        format_type="javascript"
        ;;
    css|scss|sass|less)
        format_type="css"
        ;;
    html|htm)
        format_type="html"
        ;;
    xml)
        format_type="xml"
        ;;
    graphql|gql)
        format_type="graphql"
        ;;
    *)
        # Check for special files without extension or with different patterns
        case "$filename" in
            .prettierrc|.babelrc|.eslintrc|tsconfig.json|package.json|package-lock.json)
                format_type="json"
                ;;
            *)
                # Not a supported file type
                exit 0
                ;;
        esac
        ;;
esac

# Check if prettier is available
if ! command -v prettier > /dev/null 2>&1; then
    echo "Warning: prettier not found in PATH" >&2
    exit 0
fi

# Run prettier on the file
echo "Formatting $file_path with prettier..." >&2
if prettier --write "$file_path" 2>/dev/null; then
    echo "✓ Formatted $file_path" >&2
else
    echo "✗ Failed to format $file_path" >&2
fi

exit 0
