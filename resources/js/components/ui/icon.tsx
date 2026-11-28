import React from "react";
import * as PhosphorIcons from "@phosphor-icons/react";
import type { IconProps as PhosphorIconProps } from "@phosphor-icons/react";

export interface IconProps extends PhosphorIconProps {
    name: keyof typeof PhosphorIcons;
}

const Icon: React.FC<IconProps> = ({ name, ...props }) => {
    let DynamicIcon = PhosphorIcons[name] as React.FC<PhosphorIconProps> | undefined;

    if (!DynamicIcon && typeof name === 'string' && name.endsWith('Icon')) {
        const strippedName = name.replace(/Icon$/, '') as keyof typeof PhosphorIcons;
        DynamicIcon = PhosphorIcons[strippedName] as React.FC<PhosphorIconProps> | undefined;
    }

    if (!DynamicIcon) {
        console.warn(`Icon "${name}" not found in Phosphor Icons.`);
        return null;
    }

    return <DynamicIcon {...props} />;
};

export default Icon;
